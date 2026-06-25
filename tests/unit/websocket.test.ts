import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkWebSocket } from '../../src/background/monitor'

beforeEach(() => {
  vi.restoreAllMocks()
})

class MockWebSocket {
  static OPEN = 1
  url: string
  onopen: (() => void) | null = null
  onerror: ((e: Event) => void) | null = null
  closed = false

  constructor(url: string) { this.url = url }
  close() { this.closed = true }
}

describe('checkWebSocket', () => {
  it('onopen が発火すると status=1', async () => {
    const mock = new MockWebSocket('')
    vi.stubGlobal('WebSocket', vi.fn(() => {
      setTimeout(() => mock.onopen?.(), 0)
      return mock
    }))
    const r = await checkWebSocket('wss://echo.example.com', 5000)
    expect(r.status).toBe(1)
    expect(mock.closed).toBe(true)
  })

  it('onerror が発火すると status=0', async () => {
    const mock = new MockWebSocket('')
    vi.stubGlobal('WebSocket', vi.fn(() => {
      setTimeout(() => mock.onerror?.(new Event('error')), 0)
      return mock
    }))
    const r = await checkWebSocket('wss://bad.example.com', 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('connection failed')
  })

  it('タイムアウトすると status=0', async () => {
    vi.useFakeTimers()
    const mock = new MockWebSocket('')
    vi.stubGlobal('WebSocket', vi.fn(() => mock))
    const promise = checkWebSocket('wss://slow.example.com', 100)
    vi.advanceTimersByTime(200)
    const r = await promise
    expect(r.status).toBe(0)
    expect(r.message).toContain('timeout')
    vi.useRealTimers()
  })
})
