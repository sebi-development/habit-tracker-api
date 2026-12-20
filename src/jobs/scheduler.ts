import type { JobLogger } from "./types.ts"

type SchedulerOptions = {
  tick: () => Promise<unknown>,
  everyMs: number,
  log?: JobLogger
}

export const startScheduler = ({ tick, everyMs, log = console }: SchedulerOptions) => {
  let timer: NodeJS.Timeout | undefined
  let stopped = false

  // setTimeout after each tick, not setInterval: a slow tick never overlaps the next one
  const loop = async () => {
    try {
      await tick()
    } catch (error) {
      log.error('[jobs] tick failed', error)
    }
    if (!stopped) timer = setTimeout(() => { running = loop() }, everyMs)
  }

  let running = loop()

  return {
    stop: async () => {
      stopped = true
      clearTimeout(timer)
      await running
    }
  }
}
