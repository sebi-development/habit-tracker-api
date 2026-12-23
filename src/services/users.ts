import { eq } from 'drizzle-orm'
import db from '../db/connection.ts'
import { users } from '../db/schema.ts'
import { AppError, notFoundError } from '../utils/errors.ts'
import { HTTP } from '../utils/httpStatus.ts'
import { comparePasswords } from '../utils/passwords.ts'

// Returns nothing: it either passes or throws
export const assertCurrentPassword = async (userId: string, currentPassword: string): Promise<void> => {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { password: true }
  })

  // The token can outlive the account
  if (!user) throw notFoundError('User')

  // 400, not 401: the token is fine, and clients treat 401 as "logged out"
  if (!(await comparePasswords(currentPassword, user.password))) {
    throw new AppError(HTTP.BAD_REQUEST, 'Current password is incorrect')
  }
}
