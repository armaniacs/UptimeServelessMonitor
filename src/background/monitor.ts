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

export async function checkTcp(host: string, port: number, timeoutMs: number): Promise<CheckResult> {
  if (!host || port <= 0) {
    return { status: 0, ping_ms: 0, message: 'invalid address' }
  }
  const start = performance.now()
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    await fetch(`http://${host}:${port}`, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
    clearTimeout(timer)
    return { status: 1, ping_ms: Math.round(performance.now() - start), message: 'port open' }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    // AbortError はタイムアウト、それ以外は接続失敗
    if ((err as Error)?.name === 'AbortError') {
      return { status: 0, ping_ms, message: 'timeout' }
    }
    // ECONNREFUSED等はfetchがTypeErrorで来るが、実際に接続試行できた=ポート存在確認不可
    // fetchがネットワークレベルで失敗した場合のみ status=0
    return { status: 0, ping_ms, message }
  }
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
