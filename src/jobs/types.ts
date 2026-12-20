export type JobContext = {
  now: Date,
  signal: AbortSignal,
}

export type Job = {
  name: string,
  everyMs: number,
  timeoutMs: number, // shorter than everyMs, so a run is over before the next one is due
  run: (context: JobContext) => Promise<Record<string, unknown> | void>
}

export type JobOutcome =
  | { status: 'skipped', name: string }
  | { status: 'succeeded', name: string, summary: Awaited<ReturnType<Job['run']>>, ms: number }
  | { status: 'failed', name: string, error: string, ms: number }

export type JobLogger = Pick<Console, 'info' | 'error'>
