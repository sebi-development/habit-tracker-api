import { z } from 'zod'
import { canonicalTimeZone } from '../utils/timezones.ts'

export const timezoneSchema = z
  .string()
  .trim()
  .refine((value) => canonicalTimeZone(value) !== undefined, 'Unknown timezone, use an IANA name like Europe/Bratislava')
  .transform((value) => canonicalTimeZone(value)!)

// bcrypt ignores everything after the first 72 bytes
const PASSWORD_MAX_BYTES = 72

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/\p{Lu}/u, 'Password must contain an uppercase letter')
  .regex(/[^\p{L}\p{N}\s]/u, 'Password must contain a symbol, such as ! or #')
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    'Password is too long (at most 72 bytes; letters such as ž count as 2)',
  )

export const insertUserSchema = z.object({
  email: z.email().max(255),
  username: z.string().min(3).max(50),
  password: passwordSchema,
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

export const changePasswordSchema = z.object({
  currentPassword: z.string('Current password required').nonempty(),
  newPassword: passwordSchema,
}).refine(
  (body) => body.currentPassword !== body.newPassword,
  { message: 'New password must be different from the current one', path: ['newPassword'] },
)
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
