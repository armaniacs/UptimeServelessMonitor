import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Monitor, Heartbeat, AppSettings, Maintenance } from '@/shared/types'
import { mockHeartbeatsRecent } from '../helpers/mock-sqlite'
import { createChromeMock } from '../helpers/chrome-mock'

const monitors: Monitor[] = []
const heartbeats: Heartbeat[] = []
const maintenances: Maintenance[] = []
let notifications: chrome.notifications.NotificationOptions[] = []
let sessionStorage: Record<string, unknown> = {}
let alarmListeners: Array<(alarm: chrome.alarms.Alarm) => void> = []
let messageListeners: Array<(msg: any, sender: any, sendResponse: (r: any) => void) => boolean | void> = []
let installedListeners: Array<() => void> = []
let onClickedListeners: Array<() => void> = []
let externalMessageListeners: Array<(msg: any, sender: any, sendResponse: (r: any) => void) => boolean | void> = []

async function triggerAlarm(): Promise<void> {
  for (const listener of alarmListeners) {
    listener({ name: 'usm-tick' } as chrome.alarms.Alarm)
  }
  // Allow the async runMonitoringCycle chain to complete
  await new Promise(resolve => setTimeout(resolve, 10))
}

const DEFAULT_SETTINGS: AppSettings = {
  doh_provider: 'https://cloudflare-dns.com/dns-query',
  doh_enabled: true,
  notify_re_alert_minutes: 0,
  notify_on_recovery: true,
  retention_mode: 'extended',
}

vi.mock('@/db/sqlite-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db/sqlite-client')>()
  return {
    ...actual,
    sqliteClient: {
      monitorsGetAll: () => Promise.resolve([...monitors]),
      monitorsGetByPushToken: (token: string) => {
        const found = monitors.find(m => m.push_token === token && m.active && m.id != null)
        return Promise.resolve(found ?? null)
      },
      heartbeatsAdd: (h: Omit<Heartbeat, 'id'>) => {
        const hb = { ...h, id: heartbeats.length + 1 }
        heartbeats.push(hb)
        return Promise.resolve(hb)
      },
      heartbeatsRecent: (monitorId: number, limit: number) =>
        Promise.resolve(mockHeartbeatsRecent(heartbeats, monitorId, limit)),
      maintenancesGetAll: () => Promise.resolve([...maintenances]),
      heartbeatsRollup: () => Promise.resolve(),
      dbTcpRename: () => Promise.resolve(0),
    },
    resetOffscreenReady: () => {},
    ensureOffscreen: () => Promise.resolve(),
  }
})

const mockRunMigrationIfNeeded = vi.fn(() => Promise.resolve('already-done'))
vi.mock('@/db/migration', () => ({
  runMigrationIfNeeded: mockRunMigrationIfNeeded,
}))

vi.mock('@/background/monitor', () => ({
  checkHttp: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 100, message: '200' })),
  checkDns: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 50, message: 'resolved' })),
  checkHttpPort: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 20, message: 'port open' })),
  checkKeyword: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 100, message: 'keyword found' })),
  checkJsonQuery: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 100, message: 'ok' })),
  checkWebSocket: vi.fn(() => Promise.resolve({ status: 1, ping_ms: 30, message: 'connected' })),
}))

vi.mock('@/background/retry', () => ({
  checkWithRetry: vi.fn((checker: () => Promise<any>) => checker()),
}))

vi.mock('@/background/reporter', () => ({
  sendBatchReport: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/background/badge', () => ({
  updateBadge: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/background/notification', () => ({
  isRecovery: vi.fn((prev: 0 | 1, next: 0 | 1) => prev === 0 && next === 1),
  shouldNotify: vi.fn(() => true),
}))

vi.mock('@/background/maintenance', () => ({
  isInMaintenance: vi.fn(() => false),
}))

vi.mock('@/background/push', () => ({
  handlePushHeartbeat: vi.fn(() => Promise.resolve()),
  checkPushTimeout: vi.fn(() => Promise.resolve()),
}))

vi.mock('@/shared/settings', () => ({
  getSettings: vi.fn(() => Promise.resolve(DEFAULT_SETTINGS)),
}))

function buildChromeMock() {
  notifications = []
  sessionStorage = {}
  alarmListeners = []
  messageListeners = []
  installedListeners = []
  onClickedListeners = []
  externalMessageListeners = []

  return createChromeMock({
    runtime: {
      id: 'test-extension-id',
      onInstalled: {
        addListener: vi.fn((cb: () => void) => {
          installedListeners.push(cb)
          cb() // Fire immediately like a real onInstalled event after registration
        }),
      },
      onMessage: {
        addListener: vi.fn((cb: any) => messageListeners.push(cb)),
      },
      onMessageExternal: {
        addListener: vi.fn((cb: any) => externalMessageListeners.push(cb)),
      },
      onConnect: {
        addListener: vi.fn(),
      },
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      sendMessage: vi.fn((msg: any) => {
        if (msg?.request?.type === 'db.ping') {
          return Promise.resolve({ ok: true, data: 'pong' })
        }
        return Promise.resolve()
      }),
    },
    alarms: {
      create: vi.fn(),
      get: vi.fn((_name: string, callback?: (alarm?: chrome.alarms.Alarm) => void) => {
        if (callback) callback(undefined)
        return Promise.resolve(undefined)
      }),
      onAlarm: {
        addListener: vi.fn((cb: (alarm: chrome.alarms.Alarm) => void) => alarmListeners.push(cb)),
      },
    },
    storage: {
      session: {
        get: vi.fn((key: string) => Promise.resolve({ [key]: sessionStorage[key] })),
        set: vi.fn((obj: Record<string, unknown>) => {
          Object.assign(sessionStorage, obj)
          return Promise.resolve()
        }),
      },
      local: {
        get: vi.fn(() => Promise.resolve({})),
        set: vi.fn(() => Promise.resolve()),
      },
    },
    notifications: {
      create: vi.fn((opts: chrome.notifications.NotificationOptions) => {
        notifications.push(opts)
      }),
    },
    action: {
      onClicked: {
        addListener: vi.fn((cb: () => void) => onClickedListeners.push(cb)),
      },
      setBadgeText: vi.fn(),
      setBadgeBackgroundColor: vi.fn(),
    },
    tabs: {
      query: vi.fn(() => Promise.resolve([])),
      update: vi.fn(() => Promise.resolve({})),
      create: vi.fn(() => Promise.resolve({})),
    },
    windows: {
      update: vi.fn(() => Promise.resolve({})),
    },
    offscreen: {
      hasDocument: vi.fn(() => Promise.resolve(false)),
      createDocument: vi.fn(() => Promise.resolve()),
      closeDocument: vi.fn(() => Promise.resolve()),
      Reason: { WORKERS: 'WORKERS' },
    },
  })
}

describe('background/index service worker', () => {
  beforeEach(async () => {
    vi.resetModules()
    monitors.length = 0
    heartbeats.length = 0
    maintenances.length = 0

    ;(globalThis as any).chrome = buildChromeMock()

    // Dynamic import so all mocks are hoisted/ready before module executes
    await import('@/background/index')
    // Wait for initDb().then(runIfCooledDown) to settle
    await new Promise(resolve => setTimeout(resolve, 10))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('インストール時に 1分間隔のアラームを作成する', async () => {
    expect(chrome.alarms.create).toHaveBeenCalledWith('usm-tick', { periodInMinutes: 1 })
  })

  it('監視サイクル開始時に Offscreen ping が成功する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })
    await triggerAlarm()
    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).toHaveBeenCalledWith('https://a.com', 10_000)
  })

  it('Offscreen ping が失敗すると監視サイクルをスキップする', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    vi.spyOn(chrome.runtime, 'sendMessage').mockImplementation((msg: any) => {
      if (msg?.request?.type === 'db.ping') {
        return new Promise(() => {}) // never resolves → ping timeout
      }
      return Promise.resolve()
    })

    await triggerAlarm()
    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).not.toHaveBeenCalled()
  })

  it('run-now メッセージで監視サイクルを実行する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    for (const listener of messageListeners) {
      const keepOpen = listener({ type: 'run-now' }, {}, () => {})
      expect(keepOpen).toBeFalsy()
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).toHaveBeenCalledWith('https://a.com', 10_000)
  })

  it('push メッセージで handlePushHeartbeat を呼ぶ', async () => {
    const { handlePushHeartbeat } = await import('@/background/push')

    for (const listener of messageListeners) {
      listener({ type: 'push', token: 'abc' }, {}, () => {})
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(handlePushHeartbeat).toHaveBeenCalledWith('abc')
  })

  it('アクティブな HTTP モニターをチェックして heartbeat を記録する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()


    expect(heartbeats).toHaveLength(1)
    expect(heartbeats[0].status).toBe(1)
    expect(heartbeats[0].monitor_id).toBe(1)
  })

  it('DNS モニターは DoH が無効な場合に status=0 を記録する', async () => {
    const { getSettings } = await import('@/shared/settings')
    vi.mocked(getSettings).mockResolvedValueOnce({ ...DEFAULT_SETTINGS, doh_enabled: false })

    monitors.push({ id: 1, name: 'D', type: 'dns', url: 'example.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()


    expect(heartbeats).toHaveLength(1)
    expect(heartbeats[0].status).toBe(0)
    expect(heartbeats[0].message).toBe('DoH disabled')
  })

  it('HTTP Port モニターは host:port を分割してチェックする', async () => {
    const { checkHttpPort } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'T', type: 'http-port', url: 'example.com:8080', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()


    expect(checkHttpPort).toHaveBeenCalledWith('example.com', 8080, 10_000)
  })

  it('HTTP Port モニターは IPv6 アドレスを解析する', async () => {
    const { checkHttpPort } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'T', type: 'http-port', url: '[::1]:8080', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkHttpPort).toHaveBeenCalledWith('::1', 8080, 10_000)
  })

  it('HTTP Port モニターは ポート省略の IPv6 を解析する', async () => {
    const { checkHttpPort } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'T', type: 'http-port', url: '[2001:db8::1]', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkHttpPort).toHaveBeenCalledWith('2001:db8::1', 80, 10_000)
  })

  it('HTTP Port モニターは IPv4 アドレスを解析する', async () => {
    const { checkHttpPort } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'T', type: 'http-port', url: '192.168.1.1:8080', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkHttpPort).toHaveBeenCalledWith('192.168.1.1', 8080, 10_000)
  })

  it('レガシー tcp タイプも http-port としてチェックする', async () => {
    const { checkHttpPort } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'T', type: 'tcp', url: 'example.com:8080', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkHttpPort).toHaveBeenCalledWith('example.com', 8080, 10_000)
  })

  it('レスポンスタイム超過で status=0 に反転する', async () => {
    const { checkHttp } = await import('@/background/monitor')
    vi.mocked(checkHttp).mockResolvedValueOnce({ status: 1, ping_ms: 500, message: '200' })

    monitors.push({ id: 1, name: 'Slow', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true, max_response_ms: 100 })

    await triggerAlarm()


    expect(heartbeats[0].status).toBe(0)
    expect(heartbeats[0].message).toContain('response too slow')
  })

  it('USH 設定がある場合は sendBatchReport を呼ぶ', async () => {
    const { getSettings } = await import('@/shared/settings')
    const { sendBatchReport } = await import('@/background/reporter')
    vi.mocked(getSettings).mockResolvedValueOnce({ ...DEFAULT_SETTINGS, ush: { endpoint: 'https://ush.example.com', api_key: 'k' } })

    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()


    expect(sendBatchReport).toHaveBeenCalled()
  })

  it('DOWN → UP の遷移で復旧通知を作成する', async () => {
    const { isRecovery } = await import('@/background/notification')
    vi.mocked(isRecovery).mockReturnValue(true)

    heartbeats.push({ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()


    expect(notifications.some(n => n.title?.includes('復旧'))).toBe(true)
  })

  it('メンテナンス中は通知を抑制する', async () => {
    const { isInMaintenance } = await import('@/background/maintenance')
    vi.mocked(isInMaintenance).mockReturnValue(true)

    heartbeats.push({ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })
    maintenances.push({ id: 1, title: 'M', monitor_ids: [1], type: 'once', start_at: Date.now() - 1000, end_at: Date.now() + 1000 })

    await triggerAlarm()


    expect(isInMaintenance).toHaveBeenCalled()
    expect(notifications).toHaveLength(0)
  })

  it('クールダウン中は runMonitoringCycle をスキップする', async () => {
    sessionStorage['lastRunAt'] = Date.now() - 10_000 // 30秒以内

    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    // Re-import with cooldown set
    await import('@/background/index')
    await new Promise(resolve => setTimeout(resolve, 10))

    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).not.toHaveBeenCalled()
  })

  it('無関係なアラーム名は無視する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    for (const listener of alarmListeners) {
      listener({ name: 'other-alarm' } as chrome.alarms.Alarm)
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).not.toHaveBeenCalled()
  })

  it('push モニターは checkPushTimeout を呼ぶ', async () => {
    const { checkPushTimeout } = await import('@/background/push')
    monitors.push({ id: 1, name: 'P', type: 'push', url: '', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkPushTimeout).toHaveBeenCalled()
  })

  it('DNS モニターは DoH が有効な場合に checkDns を呼ぶ', async () => {
    const { checkDns } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'D', type: 'dns', url: 'example.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkDns).toHaveBeenCalledWith('example.com', DEFAULT_SETTINGS.doh_provider, 5_000)
  })

  it('keyword モニターをチェックする', async () => {
    const { checkKeyword } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'K', type: 'keyword', url: 'https://example.com', keyword: 'test', keyword_absent: false, hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkKeyword).toHaveBeenCalled()
  })

  it('json_query モニターをチェックする', async () => {
    const { checkJsonQuery } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'J', type: 'json_query', url: 'https://example.com/data.json', json_path: '$.status', expected_value: 'ok', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkJsonQuery).toHaveBeenCalled()
  })

  it('websocket モニターをチェックする', async () => {
    const { checkWebSocket } = await import('@/background/monitor')
    monitors.push({ id: 1, name: 'W', type: 'websocket', url: 'wss://example.com/socket', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(checkWebSocket).toHaveBeenCalled()
  })

  it('UP → DOWN の遷移でダウン通知を作成する', async () => {
    heartbeats.push({ id: 1, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { checkHttp } = await import('@/background/monitor')
    vi.mocked(checkHttp).mockResolvedValueOnce({ status: 0, ping_ms: 0, message: 'timeout' })

    await triggerAlarm()

    expect(notifications.some(n => n.title?.includes('ダウンしました'))).toBe(true)
    expect(sessionStorage['lastNotifiedAt_1']).toBeDefined()
  })

  it('DOWN 継続中は再通知する', async () => {
    heartbeats.push({ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { checkHttp } = await import('@/background/monitor')
    vi.mocked(checkHttp).mockResolvedValueOnce({ status: 0, ping_ms: 0, message: 'timeout' })

    await triggerAlarm()

    expect(notifications.some(n => n.title?.includes('ダウンしています'))).toBe(true)
    expect(sessionStorage['lastNotifiedAt_1']).toBeDefined()
  })

  it('DOWN 継続中は shouldNotify が false なら通知しない', async () => {
    const { shouldNotify } = await import('@/background/notification')
    vi.mocked(shouldNotify).mockReturnValueOnce(false)

    heartbeats.push({ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { checkHttp } = await import('@/background/monitor')
    vi.mocked(checkHttp).mockResolvedValueOnce({ status: 0, ping_ms: 0, message: 'timeout' })

    await triggerAlarm()

    expect(notifications).toHaveLength(0)
  })

  it('復旧通知が無効な場合は通知しない', async () => {
    const { getSettings } = await import('@/shared/settings')
    const { isRecovery } = await import('@/background/notification')
    vi.mocked(getSettings).mockResolvedValueOnce({ ...DEFAULT_SETTINGS, notify_on_recovery: false })
    vi.mocked(isRecovery).mockReturnValue(true)

    heartbeats.push({ id: 1, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 60_000 })
    heartbeats.push({ id: 2, monitor_id: 1, status: 0, ping_ms: 0, message: 'down', time: Date.now() - 30_000 })
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(notifications).toHaveLength(0)
  })

  it('拡張アイコンクリックで既存のダッシュボードタブをフォーカスする', async () => {
    vi.mocked(chrome.tabs.query).mockImplementation(
      (_queryInfo: any, callback?: (tabs: any[]) => void) => {
        const tabs = [{ id: 5, windowId: 2 }]
        if (callback) callback(tabs)
        return Promise.resolve(tabs)
      }
    )

    for (const listener of onClickedListeners) {
      listener()
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(chrome.tabs.update).toHaveBeenCalledWith(5, { active: true })
    expect(chrome.windows.update).toHaveBeenCalledWith(2, { focused: true })
    expect(chrome.tabs.create).not.toHaveBeenCalled()
  })

  it('拡張アイコンクリックでダッシュボードタブが無ければ作成する', async () => {
    vi.mocked(chrome.tabs.query).mockImplementation(
      (_queryInfo: any, callback?: (tabs: any[]) => void) => {
        const tabs: any[] = []
        if (callback) callback(tabs)
        return Promise.resolve(tabs)
      }
    )

    for (const listener of onClickedListeners) {
      listener()
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'chrome-extension://test/src/dashboard/index.html' })
    expect(chrome.tabs.update).not.toHaveBeenCalled()
  })

  it('外部メッセージから Push heartbeat を処理する', async () => {
    const { handlePushHeartbeat } = await import('@/background/push')
    const sendResponse = vi.fn()
    const token = '550e8400-e29b-41d4-a716-446655440000'

    for (const listener of externalMessageListeners) {
      const result = listener({ type: 'push', token }, {}, sendResponse)
      expect(result).toBe(true)
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(handlePushHeartbeat).toHaveBeenCalledWith(token)
    expect(sendResponse).toHaveBeenCalledWith({ ok: true })
  })

  it('無効な形式の Push トークンでも { ok: true } を返す（非同期パス経由）', async () => {
    const { handlePushHeartbeat } = await import('@/background/push')
    const sendResponse = vi.fn()

    for (const listener of externalMessageListeners) {
      const result = listener({ type: 'push', token: 'not-a-uuid' }, {}, sendResponse)
      expect(result).toBe(true)
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    // handlePushHeartbeat is called (async path) but internally rejects the invalid token.
    // This prevents timing side-channel attacks from distinguishing valid/invalid token formats.
    expect(handlePushHeartbeat).toHaveBeenCalledWith('not-a-uuid')
    expect(sendResponse).toHaveBeenCalledWith({ ok: true })
  })
})

describe('background/index service worker - initDb not ready', () => {
  beforeEach(async () => {
    // Make initDb take a long time so tests can exercise the not-ready path.
    mockRunMigrationIfNeeded.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 1000)))
    vi.resetModules()
    monitors.length = 0
    heartbeats.length = 0
    maintenances.length = 0

    vi.spyOn(console, 'log').mockImplementation(() => {})

    ;(globalThis as any).chrome = buildChromeMock()

    await import('@/background/index')
    // Do NOT wait for initDb here.
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initDb 完了前にアラームが発火しても監視サイクルはスキップされる', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    await triggerAlarm()

    expect(heartbeats).toHaveLength(0)
    expect(console.log).toHaveBeenCalledWith('[USM] initDb not ready, skipping alarm')
  })

  it('initDb 完了前の run-now メッセージは無視される', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    for (const listener of messageListeners) {
      listener({ type: 'run-now' }, {}, () => {})
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    const { checkHttp } = await import('@/background/monitor')
    expect(checkHttp).not.toHaveBeenCalled()
    expect(console.log).toHaveBeenCalledWith('[USM] initDb not ready, ignoring run-now')
  })

  it('initDb 完了後にアラームが発火すると監視サイクルが実行される', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    // Wait for initDb to complete. runIfCooledDown() may also run one cycle.
    await new Promise(resolve => setTimeout(resolve, 1100))

    await triggerAlarm()

    expect(heartbeats.length).toBeGreaterThan(0)
    expect(heartbeats.some(h => h.status === 1)).toBe(true)
  })
})

describe('background/index service worker - initDb failure', () => {
  beforeEach(async () => {
    mockRunMigrationIfNeeded.mockRejectedValueOnce(new Error('migration failed'))
    vi.resetModules()
    monitors.length = 0
    heartbeats.length = 0
    maintenances.length = 0

    vi.spyOn(console, 'warn').mockImplementation(() => {})

    ;(globalThis as any).chrome = buildChromeMock()

    await import('@/background/index')
    await new Promise(resolve => setTimeout(resolve, 10))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('移行失敗時に catch ブロックでエラーを処理する', async () => {
    expect(mockRunMigrationIfNeeded).toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith('[USM] migration failed, continuing', expect.any(Error))
  })

  it('移行失敗後も監視サイクルは動作する', async () => {
    monitors.push({ id: 1, name: 'A', type: 'http', url: 'https://a.com', hash_mode: 'path', interval_sec: 60, active: true })

    for (const listener of alarmListeners) {
      listener({ name: 'usm-tick' } as chrome.alarms.Alarm)
    }
    await new Promise(resolve => setTimeout(resolve, 10))

    expect(heartbeats).toHaveLength(1)
    expect(heartbeats[0].status).toBe(1)
  })
})
