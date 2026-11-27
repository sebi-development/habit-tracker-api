import type { Response } from 'express'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import db from '../db/connection.ts'
import { entries, habits } from '../db/schema.ts'
import type { HabitParams } from '../validation/habits.ts'
import type { EntryParams, ListEntriesQuery } from '../validation/entries.ts'
import { and, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import { AppError } from '../utils/errors.ts'
import { ownedBy } from '../utils/ownership.ts'
import { HTTP } from '../utils/httpStatus.ts'

export const listEntries = async (req: AuthenticatedRequest<HabitParams>, res: Response) => {
  const { id } = req.params
  const { from, to, limit } = req.query as unknown as ListEntriesQuery

  // Entries have no userId: they belong to a habit, and the habit to a user. So first check the
  // habit is mine. For someone else's habit, or one that doesn't exist, the answer is the same 404.
  const habit = await db.query.habits.findFirst({
    where: ownedBy(habits, id, req.user!.id),
    columns: { id: true },
  })

  if (!habit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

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

export const deleteEntry = async (req: AuthenticatedRequest<EntryParams>, res: Response) => {
  const { id: habitId, entryId } = req.params

  // One statement, so there is no gap between checking and deleting. The entry has no owner of its
  // own: it must belong to habit `habitId` AND that habit must be mine. Not found, someone else's,
  // or an entry of a different habit all give nothing back, so the answer is the same 404.
  const [deleted] = await db
    .delete(entries)
    .where(and(
      eq(entries.id, entryId),
      inArray(
        entries.habitId,
        db.select({ id: habits.id }).from(habits).where(ownedBy(habits, habitId, req.user!.id)),
      ),
    ))
    .returning({ id: entries.id })

  if (!deleted) throw new AppError(HTTP.NOT_FOUND, 'Entry not found')

  res.status(HTTP.NO_CONTENT).send()
}
