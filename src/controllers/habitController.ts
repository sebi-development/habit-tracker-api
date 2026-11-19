import type { Response } from 'express'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import db from '../db/connection.ts'
import { habits, habitTags, entries } from '../db/schema.ts'
import type {
  CreateHabitInput,
  UpdateHabitInput,
  CompleteHabitInput,
  HabitParams,
  ListHabitsQuery,
} from '../validation/habits.ts'
import { and, asc, desc, eq, exists } from 'drizzle-orm'
import { AppError } from '../utils/errors.ts'


const uniqueTagLinks = (habitId: string, tagIds: string[]) =>
  [...new Set(tagIds)].map((tagId) => ({ habitId, tagId }))

// Habits come back from the relational query with `habitTags` join rows; the
// API exposes them as a plain `tags` array instead.
const flattenTags = <T extends { habitTags: { tag: unknown }[] }>(
  { habitTags: links, ...habit }: T
) => ({
  ...habit,
  tags: links.map((link) => link.tag)
})

// Only match habits the authenticated user owns. For anyone else's habit the
// query finds nothing, so callers answer 404 and don't reveal it exists.
const ownedBy = (habitId: string, userId: string) =>
  and(eq(habits.id, habitId), eq(habits.userId, userId))

export const createHabit = async (
  req: AuthenticatedRequest<{}, any, CreateHabitInput>,
  res: Response
) => {
  const { tagIds, ...habitData } = req.body

  const habit = await db.transaction(async (tx) => {
    const [newHabit] = await tx.insert(habits).values({
      ...habitData,
      // `!` = "trust me, it's set": authenticateToken runs before this route
      userId: req.user!.id,
    }).returning()

    if (tagIds && tagIds.length > 0) {
      await tx.insert(habitTags).values(uniqueTagLinks(newHabit.id, tagIds))
    }

    return newHabit
  })

  res.status(201).json({
    message: 'Habit created',
    habit
  })
}

export const getUserHabits = async (req: AuthenticatedRequest, res: Response) => {
  const { frequency, isActive, tagId, sort, order } = req.query as unknown as ListHabitsQuery

  const conditions = [eq(habits.userId, req.user!.id)]
  const direction = order === 'asc' ? asc : desc

  if (frequency) conditions.push(eq(habits.frequency, frequency))
  if (isActive !== undefined) {
    conditions.push(eq(habits.isActive ,isActive))
  }
  if (tagId) {
    conditions.push(
      exists(
        db.select().from(habitTags).where(and(eq(habitTags.habitId, habits.id), eq(habitTags.tagId, tagId)))
      )
    )
  }

  const userHabitsWithTags = await db.query.habits.findMany({
    where: and(...conditions),
    with: {
      habitTags: {
        with: {
          tag: true
        }
      }
    },
    orderBy: 
  })

  res.json({
    habits: userHabitsWithTags.map(flattenTags)
  })
}

export const updateHabit = async (
  req: AuthenticatedRequest<HabitParams, any, UpdateHabitInput>,
  res: Response
) => {
  const { id } = req.params
  const { tagIds, ...updates } = req.body

  const habit = await db.transaction(async (tx) => {
    const [updatedHabit] = await tx
      .update(habits)
      .set({
        ...updates,
        updatedAt: new Date()
      })
      .where(ownedBy(id, req.user!.id))
      .returning()

    // Throwing inside the transaction also rolls it back.
    if (!updatedHabit) throw new AppError(404, 'Habit not found')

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
    where: ownedBy(req.params.id, req.user!.id),
    with: {
      habitTags: { with: { tag: true } },
      // Most recent completions only, so the response stays small
      entries: { orderBy: [desc(entries.completionDate)], limit: 30 }
    }
  })

  if (!habit) throw new AppError(404, 'Habit not found')

  res.json({ habit: flattenTags(habit) })
}

export const deleteHabit = async (
  req: AuthenticatedRequest<HabitParams>,
  res: Response
) => {
  // habit_tags and entries are removed by the database (ON DELETE CASCADE)
  const [deleted] = await db
    .delete(habits)
    .where(ownedBy(req.params.id, req.user!.id))
    .returning({ id: habits.id })

  if (!deleted) throw new AppError(404, 'Habit not found')

  res.status(204).send()
}

export const completeHabit = async (
  req: AuthenticatedRequest<HabitParams, any, CompleteHabitInput>,
  res: Response
) => {
  const { id } = req.params

  const habit = await db.query.habits.findFirst({
    where: ownedBy(id, req.user!.id),
    columns: { id: true }
  })

  if (!habit) throw new AppError(404, 'Habit not found')

  const [entry] = await db
    .insert(entries)
    .values({ ...req.body, habitId: id })
    .returning()

  res.status(201).json({
    message: 'Habit completed',
    entry
  })
}
