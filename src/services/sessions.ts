import { isIP } from "node:net";
import type { Request } from "express";
import { addDays, subMinutes } from "date-fns";
import db from "../db/connection.ts";
import { sessions } from "../db/schema.ts";
import type { Transaction } from "./completions.ts";
import type { JwtPayload } from "../utils/jwt.ts";
import { and, eq, lt, ne, sql } from "drizzle-orm";

// Pass the transaction when the query has to commit or roll back with others
type DbOrTx = typeof db | Transaction

export interface Device {
  userAgent: string | undefined
  ip: string | undefined
}

// Pick: any request type fits, whatever its params or body
export const deviceOf = (req: Pick<Request, 'get' | 'ip'>): Device => ({
  userAgent: req.get('user-agent'),
  ip: req.ip,
})

// '::ffff:1.2.3.4' is how Node shows an IPv4 client on an IPv6 socket
const cleanIp = (ip: string | undefined) => {
  const plain = ip?.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '')
  return plain && isIP(plain) ? plain : null
}

export const createSession = async (conn: DbOrTx, userId: string, device: Device): Promise<string> => {
  const [session] = await conn.insert(sessions).values({
    userId,
    expiresAt: addDays(new Date(), 7),
    userAgent: device.userAgent?.slice(0, 512) || 'unknown',
    ip: cleanIp(device.ip),
  }).returning({ id: sessions.id })

  return session.id
}

// Takes the token's payload, so the two ids can't be swapped
export const deleteOtherSessions = async (conn: DbOrTx, { id, sid }: Pick<JwtPayload, 'id' | 'sid'>): Promise<void> => {
  await conn.delete(sessions).where(and(
    eq(sessions.userId, id),
    ne(sessions.id, sid),
  ))
}

// Runs on every request, but writes at most once per 10 minutes and session
export const markSessionUsed = async ({ id, lastUsedAt }: Pick<typeof sessions.$inferSelect, 'id' | 'lastUsedAt'>) => {
  const now = new Date()
  const cutoff = subMinutes(now, 10)
  if (lastUsedAt >= cutoff) return

  try {
    // Checked again here: of several requests at once, only the first one writes
    await db
      .update(sessions)
      .set({ lastUsedAt: now })
      .where(and(eq(sessions.id, id), lt(sessions.lastUsedAt, cutoff)))
  } catch (error) {
    console.error('Could not update last_used_at', error)
  }
}

export const deleteExpiredSessions = async (now: Date, queryLimitMs = 30_000): Promise<number> =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('statement_timeout', ${String(queryLimitMs)}, true)`)
    const deleted = await tx.delete(sessions).where(lt(sessions.expiresAt, now)).returning({ id: sessions.id })
    return deleted.length
  })
