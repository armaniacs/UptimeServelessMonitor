import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { DbRequest } from '@/offscreen/protocol'

describe('offscreen/main message relay', () => {
  let workerOnMessage: ((event: MessageEvent) => void) | null = null
  let workerOnError: ((err: ErrorEvent) => void) | null = null
  let postedMessages: unknown[] = []
  let runtimeListeners: Array<(msg: any, sender: any, sendResponse: (r: any) => void) => boolean | void> = []

  class MockWorker {
    url: string | URL
    type: string | undefined
    onmessage: ((event: MessageEvent) => void) | null = null
    onerror: ((err: ErrorEvent) => void) | null = null

    constructor(url: string | URL, options?: WorkerOptions) {
      this.url = url
      this.type = options?.type
      workerOnMessage = (event: MessageEvent) => this.onmessage?.(event)
      workerOnError = (err: ErrorEvent) => this.onerror?.(err)
    }

    postMessage(data: unknown) {
      postedMessages.push(data)
    }
  }

  beforeEach(async () => {
    workerOnMessage = null
    workerOnError = null
    postedMessages = []
    runtimeListeners = []

    vi.resetModules()
    vi.stubGlobal('Worker', MockWorker)
    ;(globalThis as any).chrome = {
      runtime: {
        id: 'test-extension-id',
        onMessage: {
          addListener: vi.fn((listener: any) => {
            runtimeListeners.push(listener)
          }),
        },
        connect: vi.fn(() => ({ disconnect: vi.fn(), onMessage: { addListener: vi.fn() }, onDisconnect: { addListener: vi.fn() } })),
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      },
    }

    // Dynamic import so Worker mock is in place before module executes
    await import('@/offscreen/main')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function sendToListener(msg: any, senderId = 'test-extension-id'): Promise<any> {
    return new Promise((resolve) => {
      const sendResponse = (response: any) => {
        resolve(response)
      }
      for (const listener of runtimeListeners) {
        const result = listener(msg, { id: senderId }, sendResponse)
        if (result === true) break
      }
    })
  }

  it('Worker を module 型で生成する', async () => {
    expect(workerOnMessage).not.toBeNull()
  })

  it('offscreen 宛てメッセージを Worker に転送する', async () => {
    const request: DbRequest = { type: 'db.ping' }
    const promise = sendToListener({ target: 'offscreen', requestId: 'req-1', request })

    expect(postedMessages).toHaveLength(1)
    const posted = postedMessages[0] as { requestId: string; request: DbRequest }
    expect(posted.requestId).toBe('req-1')
    expect(posted.request.type).toBe('db.ping')

    // Simulate worker response
    workerOnMessage!(new MessageEvent('message', {
      data: { requestId: 'req-1', response: { ok: true, data: 'pong' } },
    }))

    const response = await promise
    expect(response).toEqual({ ok: true, data: 'pong' })
  })

  it('target が offscreen でないメッセージは無視する', async () => {
    const result = runtimeListeners[0]!(
      { target: 'other', requestId: 'req-2', request: { type: 'db.ping' } },
      { id: 'test-extension-id' },
      () => {}
    )
    expect(result).toBe(false)
    expect(postedMessages).toHaveLength(0)
  })

  it('他の拡張機能からのメッセージは無視する', async () => {
    const result = runtimeListeners[0]!(
      { target: 'offscreen', requestId: 'req-3', request: { type: 'db.ping' } },
      { id: 'other-extension-id' },
      () => {}
    )
    expect(result).toBe(false)
    expect(postedMessages).toHaveLength(0)
  })

  it('複数の並列リクエストを独立してルーティングする', async () => {
    const promise1 = sendToListener({ target: 'offscreen', requestId: 'req-A', request: { type: 'db.ping' } })
    const promise2 = sendToListener({ target: 'offscreen', requestId: 'req-B', request: { type: 'db.ping' } })

    expect(postedMessages).toHaveLength(2)

    // Return responses out of order
    workerOnMessage!(new MessageEvent('message', {
      data: { requestId: 'req-B', response: { ok: true, data: 'b' } },
    }))
    workerOnMessage!(new MessageEvent('message', {
      data: { requestId: 'req-A', response: { ok: true, data: 'a' } },
    }))

    const [res1, res2] = await Promise.all([promise1, promise2])
    expect(res1).toEqual({ ok: true, data: 'a' })
    expect(res2).toEqual({ ok: true, data: 'b' })
  })
})
