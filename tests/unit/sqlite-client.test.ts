import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Simulate Service Worker context so _isServiceWorker becomes true and the
// offscreen-ready port listener is registered.
Object.defineProperty(globalThis, 'ServiceWorkerGlobalScope', {
  value: class ServiceWorkerGlobalScope {},
  configurable: true,
})
Object.defineProperty(globalThis, 'self', {
  value: new (globalThis.ServiceWorkerGlobalScope as any)(),
  configurable: true,
})

describe('sqlite-client pingOffscreen', () => {
  let sendMessageMock: ReturnType<typeof vi.fn>
  let hasDocumentMock: ReturnType<typeof vi.fn>
  let createDocumentMock: ReturnType<typeof vi.fn>
  let closeDocumentMock: ReturnType<typeof vi.fn>
  let connectListeners: Array<(port: any) => void> = []
  let documentExists = true

  beforeEach(() => {
    vi.resetModules()
    sendMessageMock = vi.fn()
    connectListeners = []
    documentExists = true

    closeDocumentMock = vi.fn(() => {
      documentExists = false
      return Promise.resolve()
    })
    createDocumentMock = vi.fn(() => {
      documentExists = true
      // Simulate the offscreen-ready port connection that _doEnsureOffscreen waits for.
      setTimeout(() => {
        const port = { name: 'offscreen-ready', disconnect: vi.fn() }
        for (const cb of connectListeners) cb(port)
      }, 0)
      return Promise.resolve()
    })
    hasDocumentMock = vi.fn(() => Promise.resolve(documentExists))

    ;(globalThis as any).chrome = {
      runtime: {
        id: 'test-ext-id',
        sendMessage: sendMessageMock,
        onConnect: {
          addListener: vi.fn((cb: (port: any) => void) => {
            connectListeners.push(cb)
          }),
        },
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      },
      storage: {
        session: {
          get: vi.fn(() => Promise.resolve({})),
          set: vi.fn(() => Promise.resolve()),
        },
      },
      offscreen: {
        hasDocument: hasDocumentMock,
        createDocument: createDocumentMock,
        closeDocument: closeDocumentMock,
        Reason: { WORKERS: 'WORKERS' },
      },
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function importClient() {
    const mod = await import('@/db/sqlite-client')
    return mod
  }

  it('ping が pong を返せば true を返す', async () => {
    sendMessageMock.mockResolvedValue({ ok: true, data: 'pong' })
    const { pingOffscreen } = await importClient()
    const result = await pingOffscreen(1000)
    expect(result).toBe(true)
    expect(sendMessageMock).toHaveBeenCalledTimes(1)
  })

  it('ping がタイムアウトすると既存 Offscreen を閉じて再作成する', async () => {
    sendMessageMock.mockImplementation(() => new Promise(() => {}))
    const { pingOffscreen } = await importClient()
    const result = await pingOffscreen(50)

    expect(result).toBe(false)
    expect(closeDocumentMock).toHaveBeenCalled()
    expect(createDocumentMock).toHaveBeenCalled()
  })

  it('回復後に ping が成功すれば true を返す', async () => {
    let call = 0
    sendMessageMock.mockImplementation(() => {
      call++
      if (call === 1) return new Promise(() => {}) // first ping hangs
      return Promise.resolve({ ok: true, data: 'pong' })
    })
    const { pingOffscreen } = await importClient()
    const result = await pingOffscreen(50)

    expect(result).toBe(true)
    // Grace period retry succeeds before recovery is needed
    expect(closeDocumentMock).toHaveBeenCalledTimes(0)
    expect(createDocumentMock).toHaveBeenCalledTimes(0)
    expect(sendMessageMock).toHaveBeenCalledTimes(2)
  })

  it('回復を 3 回試行しても ping が応答しなければ false を返す', async () => {
    sendMessageMock.mockImplementation(() => new Promise(() => {}))
    const { pingOffscreen } = await importClient()
    const result = await pingOffscreen(50)

    expect(result).toBe(false)
    // initial ping + grace period retry + 3 recovery pings = 5
    expect(closeDocumentMock).toHaveBeenCalledTimes(3)
    expect(createDocumentMock).toHaveBeenCalledTimes(3)
    expect(sendMessageMock).toHaveBeenCalledTimes(5)
  })

  it('allowRecovery=false の場合は回復せず false を返す', async () => {
    sendMessageMock.mockImplementation(() => new Promise(() => {}))
    const { pingOffscreen } = await importClient()
    const result = await pingOffscreen(50, 0, false)

    expect(result).toBe(false)
    expect(closeDocumentMock).not.toHaveBeenCalled()
    expect(createDocumentMock).not.toHaveBeenCalled()
  })
})
