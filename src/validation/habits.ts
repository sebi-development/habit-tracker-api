import { z } from 'zod'
import { FREQUENCIES } from '../db/schema.ts'
import { entryFieldsSchema } from './entries.ts'

// ── URL params: /api/habits/:id ───────────────────────────────────────────────────────────────────

export const habitParamsSchema = z.object({ id: z.uuid('Invalid habit id') })
export type HabitParams = z.infer<typeof habitParamsSchema>
// { id: string }

// ── POST /api/habits ──────────────────────────────────────────────────────────────────────────────

export const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(1000).optional(),
  frequency: z.enum(FREQUENCIES),
  targetCount: z.number().int().positive().optional(),
  tagIds: z.array(z.uuid()).optional(),
})
export type CreateHabitInput = z.infer<typeof createHabitSchema>
// { name: string, frequency: 'daily' | 'weekly' | 'monthly',
//   description?: string, targetCount?: number, tagIds?: string[] }

// ── PATCH /api/habits/:id ─────────────────────────────────────────────────────────────────────────

export const updateHabitSchema = createHabitSchema
  .extend({ isActive: z.boolean().optional() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>
// every CreateHabitInput field optional, plus isActive?: boolean (at least one field)

// ── GET /api/habits (query string) ────────────────────────────────────────────────────────────────

export const HABIT_SORT_KEYS = ['createdAt', 'name'] as const

export const listHabitsQuerySchema = z.object({
  frequency: z.enum(FREQUENCIES).optional(),
  isActive: z.enum(['true', 'false']).transform((val) => val === 'true').optional(),
  tagId: z.uuid().optional(),

  sort: z.enum(HABIT_SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),

  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.uuid().optional()
})
export type ListHabitsQuery = z.infer<typeof listHabitsQuerySchema>
// { frequency?: Frequency, isActive?: boolean, tagId?: string, sort: 'createdAt' | 'name',
//   order: 'asc' | 'desc', limit: number, cursor?: string }

// ── POST /api/habits/:id/complete ─────────────────────────────────────────────────────────────────

export const completeHabitSchema = entryFieldsSchema.partial().default({})
export type CompleteHabitInput = z.infer<typeof completeHabitSchema>
// { note?: string, completionDate?: Date }   (an empty body is fine)
