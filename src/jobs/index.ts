import { cleanupExpiredSessions } from "./cleanupExpiredSessions.ts";
import type { Job } from "./types.ts";

export const JOBS: Job[] = [
  cleanupExpiredSessions,
]

