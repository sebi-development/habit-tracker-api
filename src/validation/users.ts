import { z } from 'zod'
import { createSelectSchema } from 'drizzle-zod'
import { users } from '../db/schema.ts'
import { insertUserSchema } from './auth.ts'

export const selectUserSchema = createSelectSchema(users)

export const userParamsSchema = z.object({ id: z.uuid('Invalid user id') })
export type UserParams = z.infer<typeof userParamsSchema>

// Profile fields a user may change (not the password; not the id/timestamps).
export const updateUserSchema = insertUserSchema
  .omit({ password: true })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateUserInput = z.infer<typeof updateUserSchema>

export const listUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>
