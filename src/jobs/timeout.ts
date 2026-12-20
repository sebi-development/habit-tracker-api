// Stops waiting after `ms` and aborts the signal. It can't kill the work itself:
// `run` has to pass the signal on (fetch does) or limit its queries in the database.
export const withTimeout = async <T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`Timed out after ${ms} ms`)
      reject(error)
      controller.abort(error)
    }, ms)
  })

  try {
    return await Promise.race([run(controller.signal), timeout])
  } finally {
    clearTimeout(timer)
  }
}
