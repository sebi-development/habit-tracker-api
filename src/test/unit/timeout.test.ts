import { withTimeout } from '../../jobs/timeout.ts'

describe('withTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the result and leaves no timer behind', async () => {
    const result = await withTimeout(1000, async () => 'done')

    expect(result).toBe('done')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('passes an error on and leaves no timer behind', async () => {
    const failing = withTimeout(1000, async () => { throw new Error('boom') })

    await expect(failing).rejects.toThrow('boom')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('gives up exactly at the limit and aborts the signal', async () => {
    let signal: AbortSignal | undefined
    const settled = vi.fn()
    const hung = withTimeout(1000, (given) => {
      signal = given
      return new Promise(() => {})
    })
    hung.catch(settled)

    await vi.advanceTimersByTimeAsync(999)
    expect(settled).not.toHaveBeenCalled()
    expect(signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await expect(hung).rejects.toThrow('Timed out after 1000 ms')
    expect(signal?.aborted).toBe(true)
  })
})
