import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkDns } from '@/background/monitor'

describe('checkDns', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('DNS解決成功(Status=0)でstatus=1を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ Status: 0, Answer: [{ data: '1.2.3.4' }] }), { status: 200 })
    )
    const result = await checkDns('example.com', 'https://cloudflare-dns.com/dns-query', 5_000)
    expect(result.status).toBe(1)
    expect(result.message).toBe('resolved')
  })

  it('DNS解決失敗(Status=3 NXDOMAIN)でstatus=0を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ Status: 3 }), { status: 200 })
    )
    const result = await checkDns('nonexistent.invalid', 'https://cloudflare-dns.com/dns-query', 5_000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('NXDOMAIN')
  })

  it('fetch失敗でstatus=0を返す', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    const result = await checkDns('example.com', 'https://cloudflare-dns.com/dns-query', 5_000)
    expect(result.status).toBe(0)
  })

  it('正しいDoH URLにクエリを送信する', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ Status: 0 }), { status: 200 })
    )
    await checkDns('example.com', 'https://cloudflare-dns.com/dns-query', 5_000)
    const calledUrl = vi.mocked(fetch).mock.calls[0][0] as string
    expect(calledUrl).toContain('name=example.com')
    expect(calledUrl).toContain('type=A')
  })
})
