import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('sqliteClient', () => {
  let sqliteClient: typeof import('@/db/sqlite-client').sqliteClient
  let resetOffscreenReady: typeof import('@/db/sqlite-client').resetOffscreenReady
  let hasDocument = false
  let createdDocuments: chrome.offscreen.CreateParameters[] = []
  let sentMessages: unknown[] = []
  let connectListeners: Array<(port: { name: string; disconnect: () => void }) => void> = []

  beforeEach(async () => {
    vi.resetModules()

    // Simulate a Service Worker environment so the client uses the SW offscreen path.
    class ServiceWorkerGlobalScope {}
    vi.stubGlobal('ServiceWorkerGlobalScope', ServiceWorkerGlobalScope)
    vi.stubGlobal('self', Object.create(ServiceWorkerGlobalScope.prototype))

    hasDocument = false
    createdDocuments = []
    sentMessages = []
    connectListeners = []

    // Set up the chrome mock before importing the module, because the module
    // registers a runtime.onConnect listener at load time in SW mode.
    ;(globalThis as any).chrome = {
      offscreen: {
        Reason: { WORKERS: 'WORKERS' },
        hasDocument: vi.fn(() => Promise.resolve(hasDocument)),
        createDocument: vi.fn((params: chrome.offscreen.CreateParameters) => {
          hasDocument = true
          createdDocuments.push(params)
          // Simulate the Offscreen Document signaling readiness via onConnect.
          setTimeout(() => {
            for (const cb of connectListeners) {
              cb({ name: 'offscreen-ready', disconnect: vi.fn() })
            }
          }, 0)
          return Promise.resolve()
        }),
      },
      runtime: {
        sendMessage: vi.fn((msg: unknown) => {
          sentMessages.push(msg)
          return Promise.resolve({ ok: true, data: 'pong' })
        }),
        onConnect: {
          addListener: vi.fn((cb: (port: { name: string; disconnect: () => void }) => void) => {
            connectListeners.push(cb)
          }),
        },
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      },
    }

    const mod = await import('@/db/sqlite-client')
    sqliteClient = mod.sqliteClient
    resetOffscreenReady = mod.resetOffscreenReady
    resetOffscreenReady()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('初回呼び出し時に Offscreen Document を作成する', async () => {
    await sqliteClient.monitorsGetAll()
    expect(hasDocument).toBe(true)
    expect(createdDocuments).toHaveLength(1)
    expect(createdDocuments[0].url).toBe('chrome-extension://test/src/offscreen/index.html')
    expect(createdDocuments[0].reasons).toContain('WORKERS')
  })

  it('2回目以降は Document 作成をスキップする', async () => {
    await sqliteClient.monitorsGetAll()
    await sqliteClient.heartbeatsAdd({ monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() })
    expect(createdDocuments).toHaveLength(1)
  })

  it('resetOffscreenReady 後に Document がなくなっていれば再作成する', async () => {
    await sqliteClient.monitorsGetAll()
    resetOffscreenReady()
    hasDocument = false
    await sqliteClient.monitorsGetAll()
    expect(createdDocuments).toHaveLength(2)
  })

  it('既存 Document がある場合は作成しない', async () => {
    hasDocument = true
    await sqliteClient.monitorsGetAll()
    expect(createdDocuments).toHaveLength(0)
  })

  it('各メソッドが正しい request type を送信する', async () => {
    const now = Date.now()
    await sqliteClient.monitorsGetAll()
    await sqliteClient.monitorsAdd({ name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })
    await sqliteClient.monitorsUpdate(1, { name: 'B' })
    await sqliteClient.monitorsDelete(1)
    await sqliteClient.heartbeatsAdd({ monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: now })
    await sqliteClient.heartbeatsQuery(1, now - 1000, 'compact')
    await sqliteClient.heartbeatsRecent(1, 10)
    await sqliteClient.heartbeatsRollup(now, 'compact')
    await sqliteClient.maintenancesGetAll()
    await sqliteClient.maintenancesAdd({ title: 'M', monitor_ids: [], type: 'once' })
    await sqliteClient.maintenancesUpdate(1, { title: 'U' })
    await sqliteClient.maintenancesDelete(1)

    const types = sentMessages
      .map((m: any) => m.request.type)
      .filter((type: string) => type !== 'db.ping')
    expect(types).toEqual([
      'monitors.getAll',
      'monitors.add',
      'monitors.update',
      'monitors.delete',
      'heartbeats.add',
      'heartbeats.query',
      'heartbeats.recent',
      'heartbeats.rollup',
      'maintenances.getAll',
      'maintenances.add',
      'maintenances.update',
      'maintenances.delete',
    ])
  })

  it('request には target=offscreen と一意な requestId が含まれる', async () => {
    await sqliteClient.monitorsGetAll()
    const msg = sentMessages.find((m: any) => m.request.type !== 'db.ping') as any
    expect(msg.target).toBe('offscreen')
    expect(msg.requestId).toMatch(/^usm-\d+-\d+$/)
  })

  it('response.ok=false の場合はエラーを throw する', async () => {
    ;(globalThis as any).chrome.runtime.sendMessage = vi.fn((msg: any) => {
      if (msg?.request?.type === 'db.ping') {
        return Promise.resolve({ ok: true, data: 'pong' })
      }
      return Promise.resolve({ ok: false, error: 'table missing' })
    })

    await expect(sqliteClient.monitorsGetAll()).rejects.toThrow('table missing')
  })

  it('sendMessage 自体が例外を投げた場合はエラーを throw する', async () => {
    ;(globalThis as any).chrome.runtime.sendMessage = vi.fn((msg: any) => {
      if (msg?.request?.type === 'db.ping') {
        return Promise.resolve({ ok: true, data: 'pong' })
      }
      return Promise.reject(new Error('channel closed'))
    })

    await expect(sqliteClient.monitorsGetAll()).rejects.toThrow('channel closed')
  })
})
