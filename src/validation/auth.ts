import { z } from 'zod'

// Only the fields a client may send; id/timestamps are set by the db.
export const insertUserSchema = z.object({
  email: z.email().max(255),
  username: z.string().min(3).max(50),
  password: z.string().min(8).max(72),
  firstName: z.string().max(50).optional(),
  lastName: z.string().max(50).optional(),
})
export type RegisterInput = z.infer<typeof insertUserSchema>

const password = z.string().min(1, 'Password is required')
export const loginSchema = z.union([
  z.object({ email: z.email('Invalid email'), password }),
  z.object({ username: z.string().min(1, 'Username is required'), password }),
])
export type LoginInput = z.infer<typeof loginSchema>
// = { email: string; password: string } | { username: string; password: string }
