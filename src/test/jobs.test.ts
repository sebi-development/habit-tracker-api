import { eq, sql } from 'drizzle-orm'
import db from '../db/connection.ts'
import { scheduledJobs, sessions } from '../db/schema.ts'
import { deleteExpiredSessions } from '../services/sessions.ts'
import { JOBS } from '../jobs/index.ts'
import { claimJob, runDueJobs, runJob } from '../jobs/runner.ts'
import type { Job } from '../jobs/types.ts'
import { cleanupDatabase, createTestSession, createTestUser } from './setup/dbHelpers.ts'

// The jobs get this as "now", so no test depends on the real clock.
const NOW = new Date('2026-12-16T12:00:00.000Z')

const HOUR = 60 * 60 * 1000
const TIMEOUT = 10_000
const JOB = 'test-job'

const jobRow = async (name: string) => {
  const [row] = await db.select().from(scheduledJobs).where(eq(scheduledJobs.name, name))
  return row
}

const jobThat = (run: Job['run']): Job => ({ name: JOB, everyMs: HOUR, timeoutMs: TIMEOUT, run })

const fakeLog = () => ({ info: vi.fn(), error: vi.fn() })

const sessionIdsOf = async (userId: string) => {
  const rows = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId))
  return rows.map((row) => row.id)
}

describe('Background Jobs', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('deleteExpiredSessions', () => {
    it('should delete expired sessions and keep active ones', async () => {
      const { user } = await createTestUser()
      const expired = await createTestSession(user.id, '2026-12-15T12:00:00Z')
      const active = await createTestSession(user.id, '2026-12-17T12:00:00Z')

      await deleteExpiredSessions(NOW)

      const left = await sessionIdsOf(user.id)
      expect(left).toContain(active.id)
      expect(left).not.toContain(expired.id)
    })

    // authenticateToken still accepts a session that ends exactly now
    it('should keep a session that ends exactly now and delete one that ended 1 ms ago', async () => {
      const { user } = await createTestUser()
      const endsNow = await createTestSession(user.id, NOW)
      const justEnded = await createTestSession(user.id, new Date(NOW.getTime() - 1))

      await deleteExpiredSessions(NOW)

      const left = await sessionIdsOf(user.id)
      expect(left).toContain(endsNow.id)
      expect(left).not.toContain(justEnded.id)
    })

    it('should clean up for every user and return how many were deleted', async () => {
      const anna = await createTestUser()
      const ben = await createTestUser()
      await createTestSession(anna.user.id, '2026-12-01T12:00:00Z')
      await createTestSession(anna.user.id, '2026-12-10T12:00:00Z')
      await createTestSession(ben.user.id, '2026-12-15T12:00:00Z')

      expect(await deleteExpiredSessions(NOW)).toBe(3)
    })

    it('should return 0 when nothing has expired', async () => {
      const { user } = await createTestUser()

      expect(await deleteExpiredSessions(NOW)).toBe(0)
      expect(await sessionIdsOf(user.id)).toHaveLength(1)
    })
  })

  it('should let the database cancel a cleanup query that hangs', async () => {
    const { user } = await createTestUser()
    const expired = await createTestSession(user.id, '2026-12-15T12:00:00Z')

    await db.transaction(async (tx) => {
      // Holding the row's lock makes the DELETE wait
      await tx.select().from(sessions).where(eq(sessions.id, expired.id)).for('update')

      // 57014 = query_canceled
      await expect(deleteExpiredSessions(NOW, 200)).rejects.toMatchObject({ cause: { code: '57014' } })
    })

    expect(await sessionIdsOf(user.id)).toContain(expired.id)
  })

  describe('claimJob', () => {
    it('should win the first claim and create the row', async () => {
      expect(await claimJob(JOB, HOUR, NOW)).toBe(true)

      expect(await jobRow(JOB)).toMatchObject({
        nextRunAt: new Date(NOW.getTime() + HOUR),
        lastStartedAt: NOW,
        lastFinishedAt: null,
        lastError: null,
      })
    })

    it('should lose while the job is not due and leave the row alone', async () => {
      await claimJob(JOB, HOUR, NOW)

      expect(await claimJob(JOB, HOUR, NOW)).toBe(false)
      expect(await claimJob(JOB, HOUR, new Date(NOW.getTime() + HOUR - 1))).toBe(false)
      expect((await jobRow(JOB)).lastStartedAt).toEqual(NOW)
    })

    it('should win again once the job is due and move the next run', async () => {
      const later = new Date(NOW.getTime() + HOUR)
      await claimJob(JOB, HOUR, NOW)

      expect(await claimJob(JOB, HOUR, later)).toBe(true)
      expect(await jobRow(JOB)).toMatchObject({ lastStartedAt: later, nextRunAt: new Date(later.getTime() + HOUR) })
    })

    it('should keep jobs apart: claiming one does not touch another', async () => {
      await claimJob('job-a', HOUR, NOW)

      expect(await claimJob('job-b', HOUR, NOW)).toBe(true)
    })

    // Two instances ticking at the same moment, both on the first run and on a later one.
    // Two pool connections are opened first: otherwise the second claim waits for a new connection
    // and the two run one after the other (a select-then-update claim then passes too; checked).
    it('should let exactly one of two simultaneous claims win', async () => {
      await Promise.all([db.execute(sql`select pg_sleep(0.1)`), db.execute(sql`select pg_sleep(0.1)`)])

      const first = await Promise.all([claimJob(JOB, HOUR, NOW), claimJob(JOB, HOUR, NOW)])
      expect(first.filter(Boolean)).toHaveLength(1)

      const later = new Date(NOW.getTime() + HOUR)
      const second = await Promise.all([claimJob(JOB, HOUR, later), claimJob(JOB, HOUR, later)])
      expect(second.filter(Boolean)).toHaveLength(1)
    })
  })

  describe('runJob', () => {
    it('should hand the job its time, return the summary and save the finish', async () => {
      await claimJob(JOB, HOUR, NOW)
      const log = fakeLog()

      const outcome = await runJob(jobThat(async ({ now }) => ({ ranAt: now })), { now: NOW, log })

      expect(outcome).toEqual({ status: 'succeeded', name: JOB, summary: { ranAt: NOW }, ms: expect.any(Number) })
      expect(await jobRow(JOB)).toMatchObject({ lastFinishedAt: expect.any(Date), lastError: null })
      expect(log.info).toHaveBeenCalledTimes(1)
      expect(log.error).not.toHaveBeenCalled()
    })

    it('should report a throwing job as failed, log it and save the message', async () => {
      await claimJob(JOB, HOUR, NOW)
      const log = fakeLog()
      const error = new Error('mail server is down')

      const outcome = await runJob(jobThat(async () => { throw error }), { now: NOW, log })

      expect(outcome).toEqual({ status: 'failed', name: JOB, error: 'mail server is down', ms: expect.any(Number) })
      expect(await jobRow(JOB)).toMatchObject({ lastFinishedAt: expect.any(Date), lastError: 'mail server is down' })
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining(JOB), error)
    })

    it('should clear the old error after a success', async () => {
      await claimJob(JOB, HOUR, NOW)
      await db.update(scheduledJobs).set({ lastError: 'old problem' }).where(eq(scheduledJobs.name, JOB))

      await runJob(jobThat(async () => {}), { now: NOW, log: fakeLog() })

      expect((await jobRow(JOB)).lastError).toBeNull()
    })

    it('should save the reason of a database error, not the query and its parameters', async () => {
      await claimJob(JOB, HOUR, NOW)
      const failingQuery = jobThat(async () => {
        await db.execute(sql`select ${'anna@example.com'}::int`)
      })

      await runJob(failingQuery, { now: NOW, log: fakeLog() })

      const { lastError } = await jobRow(JOB)
      expect(lastError).toContain('invalid input syntax for type integer')
      expect(lastError).not.toContain('Failed query')
    })

    it('should fail a hung job at its timeout and tell it to stop', async () => {
      await claimJob(JOB, HOUR, NOW)
      let signal: AbortSignal | undefined
      const hung: Job = {
        name: JOB,
        everyMs: HOUR,
        timeoutMs: 50,
        run: (context) => {
          signal = context.signal
          return new Promise(() => {})
        },
      }

      const outcome = await runJob(hung, { now: NOW, log: fakeLog() })

      expect(outcome).toMatchObject({ status: 'failed', error: 'Timed out after 50 ms' })
      expect(signal?.aborted).toBe(true)
      expect((await jobRow(JOB)).lastError).toBe('Timed out after 50 ms')
    })

    it('should still resolve when the result cannot be saved', async () => {
      const log = fakeLog()
      vi.spyOn(db, 'update').mockImplementation(() => { throw new Error('database is down') })

      const succeeded = await runJob(jobThat(async () => {}), { now: NOW, log })
      const failed = await runJob(jobThat(async () => { throw new Error('boom') }), { now: NOW, log })

      expect(succeeded.status).toBe('succeeded')
      expect(failed).toMatchObject({ status: 'failed', error: 'boom' })
      expect(log.error).toHaveBeenCalledWith(expect.stringContaining('could not save'), expect.any(Error))
    })
  })

  describe('runDueJobs', () => {
    it('should run the due jobs and skip the others', async () => {
      await claimJob('not-due', HOUR, NOW)
      const due = vi.fn(async () => ({ sent: 2 }))
      const notDue = vi.fn(async () => {})

      const outcomes = await runDueJobs(
        [{ name: 'not-due', everyMs: HOUR, timeoutMs: TIMEOUT, run: notDue }, { name: 'due', everyMs: HOUR, timeoutMs: TIMEOUT, run: due }],
        { now: NOW, log: fakeLog() },
      )

      expect(outcomes).toEqual([
        { status: 'skipped', name: 'not-due' },
        { status: 'succeeded', name: 'due', summary: { sent: 2 }, ms: expect.any(Number) },
      ])
      expect(due).toHaveBeenCalledTimes(1)
      expect(notDue).not.toHaveBeenCalled()
    })

    it('should go on with the next job when one throws or cannot be claimed', async () => {
      const outcomes = await runDueJobs(
        [
          { name: 'throws', everyMs: HOUR, timeoutMs: TIMEOUT, run: async () => { throw new Error('boom') } },
          { name: 'bad-interval', everyMs: NaN, timeoutMs: TIMEOUT, run: async () => {} },
          { name: 'healthy', everyMs: HOUR, timeoutMs: TIMEOUT, run: async () => {} },
        ],
        { now: NOW, log: fakeLog() },
      )

      expect(outcomes.map(({ name, status }) => [name, status])).toEqual([
        ['throws', 'failed'],
        ['bad-interval', 'failed'],
        ['healthy', 'succeeded'],
      ])
    })

    // The first job can only finish once the second one runs
    it('should run jobs side by side, so a slow one does not hold up the others', async () => {
      let secondRan = () => {}
      const waitForSecond = new Promise<void>((resolve) => { secondRan = resolve })

      const outcomes = await runDueJobs(
        [
          { name: 'first', everyMs: HOUR, timeoutMs: 3000, run: () => waitForSecond },
          { name: 'second', everyMs: HOUR, timeoutMs: 3000, run: async () => secondRan() },
        ],
        { now: NOW, log: fakeLog() },
      )

      expect(outcomes.map((outcome) => outcome.status)).toEqual(['succeeded', 'succeeded'])
    })

    it('should fall back to the outer message when the cause has none', async () => {
      const error = new TypeError('fetch failed', { cause: new AggregateError([]) })

      const [outcome] = await runDueJobs([jobThat(async () => { throw error })], { now: NOW, log: fakeLog() })

      expect(outcome).toMatchObject({ status: 'failed', error: 'fetch failed' })
    })
  })

  // Two jobs with one name share a row, so the second would be skipped forever
  // A timeout as long as the interval would let a run overlap the next one on another instance
  it('should register every job with its own name and a timeout shorter than its interval', () => {
    const names = JOBS.map((job) => job.name)

    expect(new Set(names).size).toBe(names.length)
    expect(JOBS.every((job) => job.timeoutMs > 0 && job.timeoutMs < job.everyMs)).toBe(true)
  })
})
