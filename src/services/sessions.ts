import { addDays } from "date-fns";
import type db from "../db/connection.ts";
import { sessions } from "../db/schema.ts";
import type { Transaction } from "./completions.ts";

export const createSession = async (conn: typeof db | Transaction, userId: string): Promise<string> => {
  const [session] = await conn.insert(sessions).values({
    userId,
    expiresAt: addDays(new Date(), 7)
  }).returning({ id: sessions.id })

  return session.id
}