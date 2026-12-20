import { addMilliseconds } from "date-fns"
import { eq, lte } from "drizzle-orm"
import db from "../db/connection.ts"
import { scheduledJobs } from "../db/schema.ts"
import { withTimeout } from "./timeout.ts"
import type { Job, JobLogger, JobOutcome } from "./types.ts"

// For the scheduler's own queries (claim, save): a hung one would stall every later tick
const BOARD_TIMEOUT_MS = 30_000

export const claimJob = async (name: string, everyMs: number, now: Date): Promise<boolean> => {
  const nextDue = addMilliseconds(now, everyMs)

  const claimed = await db
    .insert(scheduledJobs)
    .values({ name, nextRunAt: nextDue, lastStartedAt: now })
    .onConflictDoUpdate({
      target: scheduledJobs.name,
      set: { nextRunAt: nextDue, lastStartedAt: now },
      setWhere: lte(scheduledJobs.nextRunAt, now),
    })
    .returning({ name: scheduledJobs.name })

  return claimed.length > 0
}

const errorMessage = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error)
  return (error.cause instanceof Error && error.cause.message) || error.message
}

const saveResult = async (name: string, lastError: string | null, log: JobLogger) => {
  try {
    await withTimeout(BOARD_TIMEOUT_MS, async () => {
      await db
        .update(scheduledJobs)
        .set({ lastFinishedAt: new Date(), lastError })
        .where(eq(scheduledJobs.name, name))
    })
  } catch (error) {
    log.error(`[jobs] ${name}: could not save the result`, error)
  }
}

// Never rejects: a failing job must not take the API down or stop the jobs after it.
export const runJob = async (job: Job, { now, log }: Required<RunOptions>): Promise<JobOutcome> => {
  const { name } = job
  const startedAt = performance.now()
  const elapsed = () => Math.round(performance.now() - startedAt)

  try {
    const summary = await withTimeout(job.timeoutMs, (signal) => job.run({ now, signal }))
    const ms = elapsed()

    log.info(`[jobs] ${name} succeeded in ${ms} ms`, summary ?? '')
    await saveResult(name, null, log)
    return { status: 'succeeded', name, summary, ms }
  } catch (error) {
    const ms = elapsed()
    const message = errorMessage(error)

    log.error(`[jobs] ${name} failed after ${ms} ms`, error)
    await saveResult(name, message, log)
    return { status: 'failed', name, error: message, ms }
  }
}

type RunOptions = { now?: Date, log?: JobLogger }

export const runDueJobs = async (jobs: Job[], { now = new Date(), log = console }: RunOptions = {}): Promise<JobOutcome[]> => {
  const runIfDue = async (job: Job): Promise<JobOutcome> => {
    const { name, everyMs } = job

    try {
      const claimed = await withTimeout(BOARD_TIMEOUT_MS, () => claimJob(name, everyMs, now))
      return claimed ? await runJob(job, { now, log }) : { status: 'skipped', name }
    } catch (error) {
      log.error(`[jobs] ${name}: could not claim the job`, error)
      return { status: 'failed', name, error: errorMessage(error), ms: 0 }
    }
  }

  // In parallel, so a slow job doesn't hold up the others
  return Promise.all(jobs.map(runIfDue))
}
