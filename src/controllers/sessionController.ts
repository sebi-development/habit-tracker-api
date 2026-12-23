import { and, eq, gt, desc, ne } from "drizzle-orm"
import db from "../db/connection.ts"
import { sessions } from "../db/schema.ts"
import type { AuthenticatedRequest } from "../middleware/auth.ts"
import type { Response } from 'express'
import { parseDevice } from "../utils/device.ts"
import type { SessionParams } from "../validation/sessions.ts"
import { ownedBy } from "../utils/ownership.ts"
import { notFoundError } from "../utils/errors.ts"
import { HTTP } from "../utils/httpStatus.ts"

export const listSessions = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id
  const allUserSessions = await db
    .select({
      id: sessions.id,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
      userAgent: sessions.userAgent,
      ip: sessions.ip
    })
    .from(sessions)
    .where(and(
      eq(sessions.userId, userId),
      gt(sessions.expiresAt, new Date()),
    ))
    .orderBy(desc(sessions.createdAt))

  const result = allUserSessions.map((session) => {
    const { userAgent, ...row } = session
    const device = parseDevice(userAgent)
    return { ...row, ...device, current: session.id === req.user!.sid }
  })

  res.json({
    sessions: result
  })
}

export const deleteSession = async (req: AuthenticatedRequest<SessionParams>, res: Response) => {
  const [deletedSession] = await db
    .delete(sessions)
    .where(ownedBy(sessions, req.params.id, req.user!.id))
    .returning({ id: sessions.id })

  if (!deletedSession) throw notFoundError('Session')

  res.status(HTTP.NO_CONTENT).send()
}

export const logoutOtherDevices = async (req: AuthenticatedRequest, res: Response) => {
  const deleted = await db.delete(sessions).where(and(
    eq(sessions.userId, req.user!.id),
    ne(sessions.id, req.user!.sid)
  ))

  res.status(HTTP.NO_CONTENT).send()
}
