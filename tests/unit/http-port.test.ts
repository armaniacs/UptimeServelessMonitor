import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkHttpPort } from '../../src/background/monitor'

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('checkHttpPort', () => {
  it('fetch が何らかのレスポンスを返すとき status=1', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200 }))
    const result = await checkHttpPort('example.com', 80, 5000)
    expect(result.status).toBe(1)
    expect(result.message).toBe('port open')
  })

  it('fetch が 4xx を返してもポート接続成功として status=1', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 404 }))
    const result = await checkHttpPort('example.com', 8080, 5000)
    expect(result.status).toBe(1)
  })

  it('fetch が例外を throw するとき status=0', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Connection refused')))
    const result = await checkHttpPort('example.com', 9999, 5000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('Connection refused')
  })

  it('IPv6 アドレスはブラケット付き URL で fetch する', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const result = await checkHttpPort('::1', 8080, 5000)
    expect(result.status).toBe(1)
    expect(fetchMock).toHaveBeenCalledWith('http://[::1]:8080', expect.any(Object))
  })

  it('ポート省略の IPv6 アドレスもブラケット付き URL で fetch する', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const result = await checkHttpPort('2001:db8::1', 80, 5000)
    expect(result.status).toBe(1)
    expect(fetchMock).toHaveBeenCalledWith('http://[2001:db8::1]:80', expect.any(Object))
  })

  it('IPv4 アドレスは通常の URL で fetch する', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const result = await checkHttpPort('192.168.1.1', 8080, 5000)
    expect(result.status).toBe(1)
    expect(fetchMock).toHaveBeenCalledWith('http://192.168.1.1:8080', expect.any(Object))
  })

  it('AbortError のとき status=0 でメッセージが timeout になる', async () => {
    const abortError = new DOMException('The operation was aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortError))
    const result = await checkHttpPort('example.com', 8080, 5000)
    expect(result.status).toBe(0)
    expect(result.message).toBe('timeout')
  })

  it('不正なホスト形式のとき status=0', async () => {
    const result = await checkHttpPort('', 0, 5000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('invalid address')
  })
})
