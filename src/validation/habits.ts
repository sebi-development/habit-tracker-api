import { z } from 'zod'
import { FREQUENCIES } from '../db/schema.ts'

export const createHabitSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(1000).optional(),
  frequency: z.enum(FREQUENCIES),
  targetCount: z.number().int().positive().optional(),
  tagIds: z.array(z.uuid()).optional(),
})
export type CreateHabitInput = z.infer<typeof createHabitSchema>

export const updateHabitSchema = createHabitSchema
  .extend({ isActive: z.boolean().optional() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>

export const habitParamsSchema = z.object({ id: z.uuid('Invalid habit id') })
export type HabitParams = z.infer<typeof habitParamsSchema>

// POST /habits/:id/complete. The body is optional: no body means "done just now".
export const completeHabitSchema = z.object({
  note: z.string().trim().max(500).optional(),
  completionDate: z.coerce.date()
    .refine((date) => date <= new Date(), 'Completion date cannot be in the future')
    .optional(),
}).default({})
export type CompleteHabitInput = z.infer<typeof completeHabitSchema>

// GET /habits query string
export const HABIT_SORT_KEYS = ['createdAt', 'name'] as const

export const listHabitsQuerySchema = z.object({
  frequency: z.enum(FREQUENCIES).optional(),
  isActive: z.enum(['true', 'false']).transform((val) => val === 'true').optional(),
  tagId: z.uuid().optional(),

  sort: z.enum(HABIT_SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),

  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional()
})
export type ListHabitsQuery = z.infer<typeof listHabitsQuerySchema>
