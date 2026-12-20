import env from "../env.ts";
import app from "./server.ts";
import db from "./db/connection.ts";
import { startScheduler } from "./jobs/scheduler.ts";
import { JOBS } from "./jobs/index.ts";
import { runDueJobs } from "./jobs/runner.ts";

const server = app.listen(env.PORT, () => {
  console.log(`Server running on port ${env.PORT} (${env.APP_STAGE})`)
})

const scheduler = startScheduler({
  tick: () => runDueJobs(JOBS),
  // As often as the most frequent job needs, so the database isn't woken up for nothing
  everyMs: Math.min(...JOBS.map((job) => job.everyMs)),
})

// Hosting platforms send SIGTERM on every deploy/restart. Stop taking new
// connections, let in-flight requests finish, then close the database pool.
const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`)

  // Safety net: don't hang forever on a stuck connection
  setTimeout(() => process.exit(1), 10_000).unref()

  const schedulerStopped = scheduler.stop()

  server.close(async () => {
    await schedulerStopped
    await db.$client.end()
    process.exit(0)
  })
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
