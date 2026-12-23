import { z } from 'zod'
import { createSelectSchema } from 'drizzle-zod'
import { users } from '../db/schema.ts'
import { existingPasswordSchema, insertUserSchema } from './auth.ts'

export const selectUserSchema = createSelectSchema(users)

// ── URL params: /api/users/:id ────────────────────────────────────────────────────────────────────

export const userParamsSchema = z.object({ id: z.uuid('Invalid user id') })
export type UserParams = z.infer<typeof userParamsSchema>
// { id: string }

// ── PUT /api/users/:id (profile only: email and password have their own routes) ────────────────────────────

export const updateUserSchema = insertUserSchema
  .omit({ email: true, password: true })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateUserInput = z.infer<typeof updateUserSchema>
// { username?: string, firstName?: string, lastName?: string, timezone?: string }
//   (at least one field)

// ── DELETE /api/users/:id ─────────────────────────────────────────────────────────────────────────

export const deleteUserSchema = z.object({ currentPassword: existingPasswordSchema })
export type DeleteUserInput = z.infer<typeof deleteUserSchema>
// { currentPassword: string }
