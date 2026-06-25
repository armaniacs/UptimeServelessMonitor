import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkTcp } from '../../src/background/monitor'

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('checkTcp', () => {
  it('fetch が何らかのレスポンスを返すとき status=1', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200 }))
    const result = await checkTcp('example.com', 80, 5000)
    expect(result.status).toBe(1)
    expect(result.message).toBe('port open')
  })

  it('fetch が 4xx を返してもポート接続成功として status=1', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 404 }))
    const result = await checkTcp('example.com', 8080, 5000)
    expect(result.status).toBe(1)
  })

  it('fetch が例外を throw するとき status=0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Connection refused')))
    const result = await checkTcp('example.com', 9999, 5000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('Connection refused')
  })

  it('不正なホスト形式のとき status=0', async () => {
    const result = await checkTcp('', 0, 5000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('invalid address')
  })
})
