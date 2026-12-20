// pnpm jobs:run           runs the jobs that are due (what a cron service calls)
// pnpm jobs:run <name>    runs that job now, even if it isn't due
import db from '../src/db/connection.ts'
import { JOBS } from '../src/jobs/index.ts'
import { runDueJobs, runJob } from '../src/jobs/runner.ts'
import type { JobOutcome } from '../src/jobs/types.ts'

const run = async (name: string | undefined): Promise<JobOutcome[] | undefined> => {
  if (!name) return runDueJobs(JOBS)

  const job = JOBS.find((candidate) => candidate.name === name)
  if (!job) {
    console.error(`Unknown job "${name}". Jobs: ${JOBS.map((candidate) => candidate.name).join(', ')}`)
    return undefined
  }
  return [await runJob(job, { now: new Date(), log: console })]
}

try {
  const outcomes = await run(process.argv[2])

  for (const outcome of outcomes ?? []) {
    console.log(`${outcome.name}: ${outcome.status}${outcome.status === 'failed' ? ` (${outcome.error})` : ''}`)
  }
  // A cron service shows a run as failed when the exit code isn't 0
  if (!outcomes || outcomes.some((outcome) => outcome.status === 'failed')) process.exitCode = 1
} finally {
  await db.$client.end()
}
