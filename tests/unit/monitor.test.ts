import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkHttp } from '@/background/monitor'

describe('checkHttp', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('200レスポンスでstatus=1を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(null, { status: 200 })
    )
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(1)
    expect(result.ping_ms).toBeGreaterThanOrEqual(0)
    expect(result.message).toBe('200')
  })

  it('500レスポンスでstatus=0を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(null, { status: 500 })
    )
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(0)
    expect(result.message).toBe('500')
  })

  it('fetch失敗でstatus=0を返す', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('network error')
  })

  it('URLにキャッシュバスタークエリを付与する', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 200 }))
    await checkHttp('https://example.com', 10_000)
    const calledUrl = vi.mocked(fetch).mock.calls[0][0] as string
    expect(calledUrl).toMatch(/[?&]_usm=\d+/)
  })

  it('399レスポンスはUP判定になる', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 301 }))
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(1)
  })
})
