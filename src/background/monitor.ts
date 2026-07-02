import type { Heartbeat } from '@/shared/types'

type CheckResult = Pick<Heartbeat, 'status' | 'ping_ms' | 'message'>

export async function checkHttp(url: string, timeoutMs: number): Promise<CheckResult> {
  const sep = url.includes('?') ? '&' : '?'
  const targetUrl = `${url}${sep}_usm=${Date.now()}`
  const start = performance.now()

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(targetUrl, {
      cache: 'no-store',
      signal: controller.signal,
    })
    clearTimeout(timer)
    const ping_ms = Math.round(performance.now() - start)
    const status: 0 | 1 = response.status >= 200 && response.status < 400 ? 1 : 0
    return { status, ping_ms, message: String(response.status) }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    return { status: 0, ping_ms, message }
  }
}

function formatHttpPortUrl(host: string, port: number): string {
  // IPv6 addresses must be bracketed in URLs.
  const bracketedHost = host.includes(':') ? `[${host}]` : host
  return `http://${bracketedHost}:${port}`
}

export async function checkHttpPort(host: string, port: number, timeoutMs: number): Promise<CheckResult> {
  if (!host || port <= 0) {
    return { status: 0, ping_ms: 0, message: 'invalid address' }
  }
  const start = performance.now()
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    await fetch(formatHttpPortUrl(host, port), { method: 'HEAD', cache: 'no-store', signal: controller.signal })
    clearTimeout(timer)
    return { status: 1, ping_ms: Math.round(performance.now() - start), message: 'port open' }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    // AbortError means the request timed out; anything else is a connection failure.
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 0, ping_ms, message: 'timeout' }
    }
    return { status: 0, ping_ms, message }
  }
}

export function resolvePath(obj: unknown, path: string): unknown {
  const stripped = path.replace(/^\$\.?/, '')
  if (!stripped) return obj
  return stripped.split('.').reduce((cur, key) =>
    cur != null && typeof cur === 'object' ? (cur as Record<string, unknown>)[key] : undefined, obj)
}

export async function checkKeyword(url: string, keyword: string, absent: boolean, timeoutMs: number): Promise<CheckResult> {
  const start = performance.now()
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
    clearTimeout(timer)
    const body = await response.text()
    const ping_ms = Math.round(performance.now() - start)
    if (!body) return { status: 0, ping_ms, message: 'body unreadable' }
    const found = body.includes(keyword)
    if (!absent) {
      return found
        ? { status: 1, ping_ms, message: `keyword found: ${keyword}` }
        : { status: 0, ping_ms, message: `keyword not found: ${keyword}` }
    } else {
      return found
        ? { status: 0, ping_ms, message: `keyword found (unexpected): ${keyword}` }
        : { status: 1, ping_ms, message: `keyword absent (ok): ${keyword}` }
    }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    return { status: 0, ping_ms, message: err instanceof Error ? err.message : String(err) }
  }
}

export async function checkJsonQuery(url: string, jsonPath: string, expectedValue: string, timeoutMs: number): Promise<CheckResult> {
  const start = performance.now()
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
    clearTimeout(timer)
    const ping_ms = Math.round(performance.now() - start)
    let json: unknown
    try {
      json = await response.json()
    } catch {
      return { status: 0, ping_ms, message: 'response is not valid JSON' }
    }
    const value = resolvePath(json, jsonPath)
    if (value === undefined) return { status: 0, ping_ms, message: `path not found: ${jsonPath}` }
    const actual = String(value)
    return actual === expectedValue
      ? { status: 1, ping_ms, message: `${jsonPath} = ${actual}` }
      : { status: 0, ping_ms, message: `expected "${expectedValue}", got "${actual}"` }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    return { status: 0, ping_ms, message: err instanceof Error ? err.message : String(err) }
  }
}

export function checkWebSocket(url: string, timeoutMs: number): Promise<CheckResult> {
  const start = performance.now()
  return new Promise(resolve => {
    let done = false
    const ws = new WebSocket(url)
    const timer = setTimeout(() => {
      if (done) return
      done = true
      ws.close()
      resolve({ status: 0, ping_ms: Math.round(performance.now() - start), message: 'timeout' })
    }, timeoutMs)

    ws.onopen = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      ws.close()
      resolve({ status: 1, ping_ms: Math.round(performance.now() - start), message: 'connected' })
    }
    ws.onerror = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ status: 0, ping_ms: Math.round(performance.now() - start), message: 'connection failed' })
    }
  })
}

export async function checkDns(
  fqdn: string,
  dohProvider: string,
  timeoutMs: number
): Promise<CheckResult> {
  const start = performance.now()
  const dohUrl = `${dohProvider}?name=${encodeURIComponent(fqdn)}&type=A`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(dohUrl, {
      headers: { Accept: 'application/dns-json' },
      signal: controller.signal,
    })
    clearTimeout(timer)
    const ping_ms = Math.round(performance.now() - start)
    const data = (await response.json()) as { Status: number; Answer?: unknown[] }
    if (data.Status !== 0) {
      return { status: 0, ping_ms, message: `DNS NXDOMAIN (status ${data.Status})` }
    }
    return { status: 1, ping_ms, message: 'resolved' }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    return { status: 0, ping_ms, message }
  }
}
