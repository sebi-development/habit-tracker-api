import { z } from 'zod'
import { canonicalTimeZone } from '../utils/timezones.ts'

// ── Building blocks ───────────────────────────────────────────────────────────────────────────────

// 'europe/bratislava' -> 'Europe/Bratislava'; unknown zones fail
export const timezoneSchema = z
  .string()
  .trim()
  .refine((value) => canonicalTimeZone(value) !== undefined, 'Unknown timezone, use an IANA name like Europe/Bratislava')
  .transform((value) => canonicalTimeZone(value)!)

// bcrypt ignores everything after the first 72 bytes
const PASSWORD_MAX_BYTES = 72

// For every NEW password (register, change password), never for login
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/\p{Lu}/u, 'Password must contain an uppercase letter')
  .regex(/[^\p{L}\p{N}\s]/u, 'Password must contain a symbol, such as ! or #')
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    'Password is too long (at most 72 bytes; letters such as ž count as 2)',
  )

// For a password the user already has (login, confirmations): no rules, it only has to match the stored hash
export const existingPasswordSchema = z.string('Password is required').min(1, 'Password is required')

// ── POST /api/auth/register (also the base of PUT /api/users/:id) ────────────────────────────────

export const insertUserSchema = z.object({
  email: z.email().max(255).toLowerCase(),
  username: z.string().min(3).max(50),
  password: passwordSchema,
  firstName: z.string().max(50).optional(),
  lastName: z.string().max(50).optional(),
  timezone: timezoneSchema,
})
export type RegisterInput = z.infer<typeof insertUserSchema>
// { email: string, username: string, password: string, timezone: string,
//   firstName?: string, lastName?: string }

// ── POST /api/auth/login ──────────────────────────────────────────────────────────────────────────

export const loginSchema = z.union([
  z.object({ email: z.email('Invalid email').toLowerCase(), password: existingPasswordSchema }),
  z.object({ username: z.string().min(1, 'Username is required'), password: existingPasswordSchema }),
])
export type LoginInput = z.infer<typeof loginSchema>
// { email: string, password: string } | { username: string, password: string }

// ── PUT /api/auth/email ───────────────────────────────────────────────────────────────────────────

export const changeEmailSchema = z.object({
  email: insertUserSchema.shape.email,
  currentPassword: existingPasswordSchema,
})
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>
// { email: string, currentPassword: string }

// ── PUT /api/auth/password ────────────────────────────────────────────────────────────────────────

export const changePasswordSchema = z.object({
  currentPassword: existingPasswordSchema,
  newPassword: passwordSchema,
}).refine(
  (body) => body.currentPassword !== body.newPassword,
  { message: 'New password must be different from the current one', path: ['newPassword'] },
)
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
// { currentPassword: string, newPassword: string }
