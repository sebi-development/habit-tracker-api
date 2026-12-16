import { and, eq, gt, desc } from "drizzle-orm"
import db from "../db/connection.ts"
import { sessions } from "../db/schema.ts"
import type { AuthenticatedRequest } from "../middleware/auth.ts"
import type { Response } from 'express'
import { parseDevice } from "../utils/device.ts"

export const listSessions = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id
  const allUserSessions = await db
    .select({
      id: sessions.id,
      expiresAt: sessions.expiresAt,
      createdAt: sessions.createdAt,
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
