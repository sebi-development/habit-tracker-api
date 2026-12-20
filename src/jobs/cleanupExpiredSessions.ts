import { deleteExpiredSessions } from "../services/sessions.ts";
import type { Job } from "./types.ts";

export const cleanupExpiredSessions = {
  name: 'cleanup-expired-sessions',
  everyMs: 24 * 60 * 60 * 1000, // 24h
  timeoutMs: 60 * 1000,
  run: async ({ now }) => {
    const removed = await deleteExpiredSessions(now)
    return { removed }
  }
} satisfies Job