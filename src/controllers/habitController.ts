import type { Response } from 'express'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import db from '../db/connection.ts'
import { habits, habitTags, entries, tags } from '../db/schema.ts'
import type {
  CreateHabitInput,
  UpdateHabitInput,
  CompleteHabitInput,
  HabitParams,
  ListHabitsQuery,
} from '../validation/habits.ts'
import { and, asc, desc, eq, exists, gte, inArray, sql, type AnyColumn } from 'drizzle-orm'
import { AppError } from '../utils/errors.ts'
import { ownedBy } from '../utils/ownership.ts'
import { HTTP } from '../utils/httpStatus.ts'
import { assertRoomInPeriod, lockOwnHabit } from '../services/completions.ts'
import { count } from 'console'
import { lt } from 'zod'


const uniqueTagLinks = (habitId: string, tagIds: string[]) =>
  [...new Set(tagIds)].map((tagId) => ({ habitId, tagId }))

const assertOwnTags = async (userId: string, tagIds: string[]) => {
  const uniqueIds = [...new Set(tagIds)]

  const ownedTags = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(inArray(tags.id, uniqueIds), eq(tags.userId, userId)))

  if (ownedTags.length !== uniqueIds.length) {
    throw new AppError(HTTP.BAD_REQUEST, 'One or more tags do not exist')
  }
}

// Habits come back from the relational query with `habitTags` join rows; the
// API exposes them as a plain `tags` array instead.
const flattenTags = <T extends { habitTags: { tag: unknown }[] }>(
  { habitTags: links, ...habit }: T
) => ({
  ...habit,
  tags: links.map((link) => link.tag)
})



export const createHabit = async (
  req: AuthenticatedRequest<{}, unknown, CreateHabitInput>,
  res: Response
) => {
  const { tagIds, ...habitData } = req.body

  // Before the transaction: a failed check never starts one, so nothing can be half-saved.
  if (tagIds && tagIds.length > 0) await assertOwnTags(req.user!.id, tagIds)

  const habit = await db.transaction(async (tx) => {
    const [newHabit] = await tx.insert(habits).values({
      ...habitData,
      userId: req.user!.id,
    }).returning()

    if (tagIds && tagIds.length > 0) {
      await tx.insert(habitTags).values(uniqueTagLinks(newHabit.id, tagIds))
    }

    return newHabit
  })

  res.status(HTTP.CREATED).json({
    message: 'Habit created',
    habit
  })
}

const sortColumns: Record<ListHabitsQuery['sort'], AnyColumn> = { createdAt: habits.createdAt, name: habits.name }
export const getUserHabits = async (req: AuthenticatedRequest, res: Response) => {
  const { frequency, isActive, tagId, sort, order, cursor, limit } = req.query as unknown as ListHabitsQuery

  const conditions = [eq(habits.userId, req.user!.id)]
  const direction = order === 'asc' ? asc : desc

  if (cursor) {
    const bookmark = await db.query.habits.findFirst({ where: ownedBy(habits, cursor, req.user!.id) })
    if (!bookmark) throw new AppError(HTTP.BAD_REQUEST, 'Invalid cursor')

    const operator = order === 'asc' ? sql`>` : sql`<`
    conditions.push(sql`
  (${sortColumns[sort]}, ${habits.id}) ${operator} (
    select ${sortColumns[sort]}, ${habits.id} from ${habits} where ${habits.id} = ${cursor}
  )
  ` )

  }

  if (frequency) conditions.push(eq(habits.frequency, frequency))
  if (isActive !== undefined) {
    conditions.push(eq(habits.isActive, isActive))
  }
  if (tagId) {
    conditions.push(
      exists(
        db.select().from(habitTags).where(and(eq(habitTags.habitId, habits.id), eq(habitTags.tagId, tagId)))
      )
    )
  }

  // Up to `limit + 1` habits: the extra one only tells us whether another page exists
  // and is never sent to the client.
  const rows = await db.query.habits.findMany({
    where: and(...conditions),
    with: {
      habitTags: {
        with: {
          tag: true
        },
      }
    },
    orderBy: [direction(sortColumns[sort]), direction(habits.id)],
    limit: limit + 1
  })

  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  // The cursor is the id of the last habit we send; the next request continues after it.
  const nextCursor = hasMore ? page.at(-1)!.id : null

  res.json({
    habits: page.map(flattenTags),
    pagination: { limit, hasMore, nextCursor }
  })
}

export const updateHabit = async (
  req: AuthenticatedRequest<HabitParams, unknown, UpdateHabitInput>,
  res: Response
) => {
  const { id } = req.params
  const { tagIds, ...updates } = req.body

  // tagIds: [] means "remove all my tags" and needs no check; inArray can't take an empty list.
  if (tagIds && tagIds.length > 0) await assertOwnTags(req.user!.id, tagIds)

  const habit = await db.transaction(async (tx) => {
    const [updatedHabit] = await tx
      .update(habits)
      .set({
        ...updates,
        updatedAt: new Date()
      })
      .where(ownedBy(habits, id, req.user!.id))
      .returning()

    if (!updatedHabit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

    // undefined = leave tags alone, [] = remove all, [...] = replace
    if (tagIds !== undefined) {
      await tx.delete(habitTags).where(eq(habitTags.habitId, id))

      if (tagIds.length > 0) {
        await tx.insert(habitTags).values(uniqueTagLinks(id, tagIds))
      }
    }

    return updatedHabit
  })

  // Respond only after the transaction committed.
  res.json({
    message: 'Habit was updated',
    habit
  })
}

export const getHabit = async (
  req: AuthenticatedRequest<HabitParams>,
  res: Response
) => {
  const habit = await db.query.habits.findFirst({
    where: ownedBy(habits, req.params.id, req.user!.id),
    with: {
      habitTags: { with: { tag: true } },
      // Most recent completions only, so the response stays small
      entries: { orderBy: [desc(entries.completionDate)], limit: 30 }
    }
  })

  if (!habit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

  res.json({ habit: flattenTags(habit) })
}

export const deleteHabit = async (
  req: AuthenticatedRequest<HabitParams>,
  res: Response
) => {
  const [deleted] = await db
    .delete(habits)
    .where(ownedBy(habits, req.params.id, req.user!.id))
    .returning({ id: habits.id })

  if (!deleted) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

  res.status(HTTP.NO_CONTENT).send()
}

export const completeHabit = async (
  req: AuthenticatedRequest<HabitParams, unknown, CompleteHabitInput>,
  res: Response
) => {
  const { id: habitId } = req.params

  const entry = await db.transaction(async (tx) => {
    const habit = await lockOwnHabit(tx, habitId, req.user!.id)

    if (!habit) throw new AppError(HTTP.NOT_FOUND, 'Habit not found')

    const completionDate = req.body.completionDate ?? new Date()
    await assertRoomInPeriod(tx, habit, completionDate)

    const [newEntry] = await tx
      .insert(entries)
      .values({ ...req.body, habitId, completionDate })
      .returning()

    return newEntry
  })

  res.status(HTTP.CREATED).json({
    message: 'Habit completed',
    entry
  })
}
