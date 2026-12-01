import { z } from 'zod'
import { canonicalTimeZone } from '../utils/timezones.ts'

// An IANA timezone name such as 'Europe/Bratislava'. Stored in its canonical spelling.
export const timezoneSchema = z
  .string()
  .trim()
  .refine((value) => canonicalTimeZone(value) !== undefined, 'Unknown timezone, use an IANA name like Europe/Bratislava')
  .transform((value) => canonicalTimeZone(value)!)

export const insertUserSchema = z.object({
  email: z.email().max(255),
  username: z.string().min(3).max(50),
  password: z.string().min(8).max(72),
  firstName: z.string().max(50).optional(),
  lastName: z.string().max(50).optional(),
  timezone: timezoneSchema,
})
export type RegisterInput = z.infer<typeof insertUserSchema>

const password = z.string().min(1, 'Password is required')
export const loginSchema = z.union([
  z.object({ email: z.email('Invalid email'), password }),
  z.object({ username: z.string().min(1, 'Username is required'), password }),
])
export type LoginInput = z.infer<typeof loginSchema>
// = { email: string; password: string } | { username: string; password: string }
