import type { Request, Response } from 'express'
import db from '../db/connection.ts'
import { sessions, users, type User } from '../db/schema.ts'
import type { ChangeEmailInput, ChangePasswordInput, RegisterInput, LoginInput } from '../validation/auth.ts'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import { generateToken } from '../utils/jwt.ts'
import { comparePasswords, hashPassword } from '../utils/passwords.ts'
import { AppError } from '../utils/errors.ts'
import { eq } from 'drizzle-orm'
import { HTTP } from '../utils/httpStatus.ts'
import { createSession, deleteOtherSessions, deviceOf } from '../services/sessions.ts'
import { assertCurrentPassword } from '../services/users.ts'

export const register = async (req: Request<unknown, unknown, RegisterInput>, res: Response) => {
  const { email, username, password, firstName, lastName, timezone } = req.body
  const hashedPassword = await hashPassword(password)

  const { user, sid } = await db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({
      email,
      username,
      firstName,
      lastName,
      timezone,
      password: hashedPassword
    }).returning({
      id: users.id,
      email: users.email,
      username: users.username,
      firstName: users.firstName,
      lastName: users.lastName,
      timezone: users.timezone,
      createdAt: users.createdAt
    })

    const sid = await createSession(tx, user.id, deviceOf(req))

    return { user, sid }
  })

  const token = await generateToken({
    id: user.id,
    email: user.email,
    username: user.username,
    sid
  })

  res.status(HTTP.CREATED).json({
    status: 'success',
    message: 'Registration successful',
    user,
    token
  })
}

export const login = async (req: Request<unknown, unknown, LoginInput>, res: Response) => {
  const { password } = req.body
  // `in` narrows the union: in each branch TS knows which field exists
  const user = await db.query.users.findFirst({
    where: 'email' in req.body
      ? eq(users.email, req.body.email)
      : eq(users.username, req.body.username)
  })

  if (!user || !(await comparePasswords(password, user.password))) {
    throw new AppError(HTTP.UNAUTHORIZED, 'Invalid credentials')
  }

  const token = await generateToken({
    id: user.id,
    email: user.email,
    username: user.username,
    sid: await createSession(db, user.id, deviceOf(req))
  })

  res.json({
    message: 'Login success',
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      timezone: user.timezone,
      createdAt: user.createdAt
    },
    token
  })
}

export const changePassword = async (req: AuthenticatedRequest<unknown, unknown, ChangePasswordInput>, res: Response) => {
  const { currentPassword, newPassword } = req.body
  const userId = req.user!.id

  await assertCurrentPassword(userId, currentPassword)
  const hashedPassword = await hashPassword(newPassword)

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ password: hashedPassword, updatedAt: new Date() })
      .where(eq(users.id, userId))
    await deleteOtherSessions(tx, req.user!)
  })

  res.status(HTTP.NO_CONTENT).send()
}

export const changeEmail = async (req: AuthenticatedRequest<unknown, unknown, ChangeEmailInput>, res: Response) => {
  const { email, currentPassword } = req.body
  const userId = req.user!.id

  await assertCurrentPassword(userId, currentPassword)

  // A taken email (unique violation) becomes a 409 in errorHandler
  await db.update(users).set({ email, updatedAt: new Date() }).where(eq(users.id, userId))

  res.status(HTTP.NO_CONTENT).send()
}

export const logout = async (req: AuthenticatedRequest, res: Response) => {
  await db.delete(sessions).where(eq(sessions.id, req.user!.sid))

  res.status(HTTP.NO_CONTENT).send()
}
