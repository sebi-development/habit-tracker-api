import { z } from 'zod'
import { createSelectSchema } from 'drizzle-zod'
import { users } from '../db/schema.ts'
import { existingPasswordSchema, insertUserSchema } from './auth.ts'

export const selectUserSchema = createSelectSchema(users)

// ── URL params: /api/users/:id ────────────────────────────────────────────────────────────────────

export const userParamsSchema = z.object({ id: z.uuid('Invalid user id') })
export type UserParams = z.infer<typeof userParamsSchema>
// { id: string }

// ── PUT /api/users/:id (profile only: the password has its own route) ────────────────────────────

export const updateUserSchema = insertUserSchema
  .omit({ password: true })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateUserInput = z.infer<typeof updateUserSchema>
// { email?: string, username?: string, firstName?: string, lastName?: string, timezone?: string }
//   (at least one field)

// ── DELETE /api/users/:id ─────────────────────────────────────────────────────────────────────────

export const deleteUserSchema = z.object({ currentPassword: existingPasswordSchema })
export type DeleteUserInput = z.infer<typeof deleteUserSchema>
// { currentPassword: string }

// ── GET /api/users (query string) ─────────────────────────────────────────────────────────────────

export const listUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>
// { limit: number, offset: number }
