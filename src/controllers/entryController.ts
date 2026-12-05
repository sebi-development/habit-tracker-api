import type { Response } from 'express'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import db from '../db/connection.ts'
import { entries, habits } from '../db/schema.ts'
import type { HabitParams } from '../validation/habits.ts'
import type { EntryParams, ListEntriesQuery, UpdateEntryInput } from '../validation/entries.ts'
import { and, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import { parseInstant } from '../utils/dates.ts'
import { assertRoomInPeriod, lockOwnHabit } from '../services/completions.ts'
import { AppError } from '../utils/errors.ts'
import { ownedBy } from '../utils/ownership.ts'
import { HTTP } from '../utils/httpStatus.ts'

export const listEntries = async (req: AuthenticatedRequest<HabitParams>, res: Response) => {
  const { id } = req.params
  const { limit, ...range } = req.query as unknown as ListEntriesQuery

  const habit = await db.query.habits.findFirst({
    where: ownedBy(habits, id, req.user!.id),
    columns: { id: true },
    with: { user: { columns: { timezone: true } } },
  })

  if (!habit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

  // A date without a time means midnight in the user's timezone.
  const { timezone } = habit.user
  const from = range.from && parseInstant(range.from, timezone)
  const to = range.to && parseInstant(range.to, timezone)

  if (from && to && from > to) throw new AppError(HTTP.BAD_REQUEST, 'from must not be after to')

  const conditions = [eq(entries.habitId, id)]

  // The range is half-open: `from` is included, `to` is not.
  if (from) conditions.push(gte(entries.completionDate, from))
  if (to) conditions.push(lt(entries.completionDate, to))

  const list = await db
    .select()
    .from(entries)
    .where(and(...conditions))
    .orderBy(desc(entries.completionDate))
    .limit(limit)

  res.json({ entries: list })
}

// An entry has no owner of its own: it must belong to habit `habitId`, and that habit must be mine.
// Not found, someone else's, or an entry of a different habit all match nothing, so callers answer 404.
const ownEntry = (entryId: string, habitId: string, userId: string) =>
  and(
    eq(entries.id, entryId),
    inArray(entries.habitId, db.select({ id: habits.id }).from(habits).where(ownedBy(habits, habitId, userId))),
  )

export const updateEntry = async (req: AuthenticatedRequest<EntryParams, unknown, UpdateEntryInput>, res: Response) => {
  const { id: habitId, entryId } = req.params
  const { completionDate } = req.body
  const userId = req.user!.id

  const entry = await db.transaction(async (tx) => {
    if (completionDate) {
      const habit = await lockOwnHabit(tx, habitId, userId)
      const [current] = await tx
        .select({ completionDate: entries.completionDate })
        .from(entries)
        .where(ownEntry(entryId, habitId, userId))

      if (habit && current) await assertRoomInPeriod(tx, habit, completionDate, current.completionDate)
    }

    const [updated] = await tx
      .update(entries)
      .set(req.body)
      .where(ownEntry(entryId, habitId, userId))
      .returning()

    return updated
  })

  if (!entry) throw new AppError(HTTP.NOT_FOUND, 'Entry not found')

  res.json({ entry })
}

export const deleteEntry = async (req: AuthenticatedRequest<EntryParams>, res: Response) => {
  const { id: habitId, entryId } = req.params

  const [deleted] = await db
    .delete(entries)
    .where(ownEntry(entryId, habitId, req.user!.id))
    .returning({ id: entries.id })

  if (!deleted) throw new AppError(HTTP.NOT_FOUND, 'Entry not found')

  res.status(HTTP.NO_CONTENT).send()
}
