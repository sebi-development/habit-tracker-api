import { isIP } from "node:net";
import type { Request } from "express";
import { addDays } from "date-fns";
import type db from "../db/connection.ts";
import { sessions } from "../db/schema.ts";
import type { Transaction } from "./completions.ts";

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

export const createSession = async (conn: typeof db | Transaction, userId: string, device: Device): Promise<string> => {
  const [session] = await conn.insert(sessions).values({
    userId,
    expiresAt: addDays(new Date(), 7),
    userAgent: device.userAgent?.slice(0, 512) || 'unknown',
    ip: cleanIp(device.ip),
  }).returning({ id: sessions.id })

  return session.id
}
