/** Compose cancellation and a bounded deadline without retaining event listeners. */
export function requestScope(signals: (AbortSignal | null | undefined)[], timeout = 20_000) {
  const controller = new AbortController()
  const sources = [...new Set(signals.filter((signal): signal is AbortSignal => !!signal))]
  let timer: ReturnType<typeof setTimeout> | undefined
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    if (timer !== undefined) clearTimeout(timer)
    sources.forEach(signal => signal.removeEventListener('abort', abort))
  }
  const abort = () => {
    controller.abort()
    close()
  }
  for (const signal of sources) {
    if (signal.aborted) {
      abort()
      break
    }
    signal.addEventListener('abort', abort, { once: true })
  }
  if (!closed) timer = setTimeout(abort, timeout)
  return { signal: controller.signal, close }
}

export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new Error('Request cancelled'))
    if (signal.aborted) { aborted(); return }
    signal.addEventListener('abort', aborted, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', aborted))
  })
}
