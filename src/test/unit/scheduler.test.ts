import { startScheduler } from '../../jobs/scheduler.ts'

const MINUTE = 60_000

// A tick that runs until the test calls finish()
const slowTick = () => {
  let finish = () => {}
  const tick = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
  return { tick, finish: () => finish() }
}

describe('startScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('ticks at once and then after every interval', async () => {
    const tick = vi.fn(async () => {})

    startScheduler({ tick, everyMs: MINUTE })
    expect(tick).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(MINUTE - 1)
    expect(tick).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1)
    expect(tick).toHaveBeenCalledTimes(2)
  })

  it('waits for a slow tick and only then starts counting to the next one', async () => {
    const { tick, finish } = slowTick()
    startScheduler({ tick, everyMs: MINUTE })

    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(tick).toHaveBeenCalledTimes(1)

    finish()
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(tick).toHaveBeenCalledTimes(2)
  })

  it('does not tick again after stop()', async () => {
    const tick = vi.fn(async () => {})
    const scheduler = startScheduler({ tick, everyMs: MINUTE })
    await vi.advanceTimersByTimeAsync(0)

    await scheduler.stop()

    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it('stop() waits for the running tick, which then plans no new one', async () => {
    const { tick, finish } = slowTick()
    const scheduler = startScheduler({ tick, everyMs: MINUTE })
    const stopped = vi.fn()

    const stopping = scheduler.stop().then(stopped)
    await vi.advanceTimersByTimeAsync(0)
    expect(stopped).not.toHaveBeenCalled()

    finish()
    await stopping
    await vi.advanceTimersByTimeAsync(5 * MINUTE)
    expect(tick).toHaveBeenCalledTimes(1)
  })

  it('logs a failing tick and keeps going', async () => {
    const tick = vi.fn(async () => { throw new Error('boom') })
    const log = { info: vi.fn(), error: vi.fn() }

    startScheduler({ tick, everyMs: MINUTE, log })
    await vi.advanceTimersByTimeAsync(MINUTE)

    expect(tick).toHaveBeenCalledTimes(2)
    expect(log.error).toHaveBeenCalledTimes(2)
  })
})
