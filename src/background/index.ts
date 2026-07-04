import { sqliteClient as db, resetOffscreenReady, ensureOffscreen, pingOffscreen } from '@/db/sqlite-client'
import { runMigrationIfNeeded } from '@/db/migration'
import { checkHttp, checkDns, checkHttpPort, checkKeyword, checkJsonQuery, checkWebSocket } from './monitor'
import { checkWithRetry } from './retry'
import { sendBatchReport, type ReportEntry } from './reporter'
import { updateBadge } from './badge'
import { isRecovery, shouldNotify } from './notification'
import { isInMaintenance } from './maintenance'
import { handlePushHeartbeat, checkPushTimeout } from './push'
import type { Monitor, AppSettings } from '@/shared/types'
import { getSettings } from '@/shared/settings'

const ALARM_NAME = 'usm-tick'
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 5_000
const COOLDOWN_MS = 30_000

let _dbReady = false

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
})

// 再読み込み・Chrome起動・suspend復帰時に即時実行（30秒クールダウン）
chrome.alarms.get(ALARM_NAME, alarm => {
  if (!alarm) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
  }
})

// Offscreen起動 + 移行（失敗しても SW は動作継続）
initDb()
  .then(() => {
    _dbReady = true
    return runIfCooledDown()
  })
  .catch((err) => {
    console.warn('[USM] initDb failed, continuing with degraded mode', err)
    _dbReady = true
  })

chrome.action.onClicked.addListener(() => {
  const url = chrome.runtime.getURL('src/dashboard/index.html')
  chrome.tabs.query({ url }, tabs => {
    if (tabs.length > 0 && tabs[0].id != null) {
      chrome.tabs.update(tabs[0].id, { active: true })
      chrome.windows.update(tabs[0].windowId!, { focused: true })
    } else {
      chrome.tabs.create({ url })
    }
  })
})

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return
  if (!_dbReady) {
    console.log('[USM] initDb not ready, skipping alarm')
    return
  }
  await runMonitoringCycle()
})

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'run-now') {
    if (!_dbReady) {
      console.log('[USM] initDb not ready, ignoring run-now')
      return
    }
    void runMonitoringCycle()
  }
  if (msg?.type === 'push' && typeof msg.token === 'string') {
    void handlePushHeartbeat(msg.token)
  }
})

// Extension pages connect on this port to wake the SW and wait for the offscreen document.
// Using a port (not sendMessage) keeps the SW alive while ensureOffscreen() runs async.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ensure-offscreen') return
  let disconnected = false
  port.onDisconnect.addListener(() => { disconnected = true })
  void ensureOffscreen()
    .then(() => { if (!disconnected) port.postMessage({ ok: true }) })
    .catch((err) => { if (!disconnected) port.postMessage({ ok: false, error: String(err) }) })
})

// 外部ページからのPush受信（Dead Man's Switch）
chrome.runtime.onMessageExternal.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'push' && typeof msg.token === 'string') {
    // Always route through the async handler so response timing does not
    // reveal whether the token format is valid (timing side-channel defense).
    void handlePushHeartbeat(msg.token).then(() => {
      sendResponse({ ok: true })
    })
  } else {
    // Always respond so the caller cannot distinguish invalid-format / rate-limited
    // / invalid-token states by the presence of a response.
    sendResponse({ ok: true })
  }
  // Keep the message channel open until the async handler finishes.
  return true
})

async function initDb(): Promise<void> {
  // Always ensure the offscreen document exists first.
  // runMigrationIfNeeded fast-paths to 'already-done' and never calls ensureOffscreen,
  // so we must call it explicitly here on every SW startup.
  await ensureOffscreen()
  try {
    const result = await runMigrationIfNeeded()
    console.log('[USM] migration:', result)
  } catch (err) {
    console.warn('[USM] migration failed, continuing', err)
    resetOffscreenReady()
  }

  try {
    await renameTcpToHttpPortIfNeeded()
  } catch (err) {
    console.warn('[USM] tcp rename failed, continuing', err)
  }
}

const TCP_RENAME_FLAG = 'migration_tcp_rename_done'

/**
 * One-time data migration: renames legacy monitor type 'tcp' to 'http-port'.
 * This guard exists for users upgrading from versions before PBI-30 and can be
 * removed once all active installations have passed this point.
 */
async function renameTcpToHttpPortIfNeeded(): Promise<void> {
  const stored = await chrome.storage.local.get(TCP_RENAME_FLAG) as Record<string, boolean>
  if (stored[TCP_RENAME_FLAG]) return

  const count = await db.dbTcpRename()
  console.log('[USM] renamed tcp → http-port:', count)
  await chrome.storage.local.set({ [TCP_RENAME_FLAG]: true })
}

async function runIfCooledDown(): Promise<void> {
  const { lastRunAt } = await chrome.storage.session.get('lastRunAt') as { lastRunAt?: number }
  if (lastRunAt && Date.now() - lastRunAt < COOLDOWN_MS) return
  await runMonitoringCycle()
}

async function runMonitoringCycle(): Promise<void> {
  const pingOk = await pingOffscreen()
  if (!pingOk) {
    console.warn('[USM] Offscreen ping failed; skipping monitoring cycle')
    return
  }

  await chrome.storage.session.set({ lastRunAt: Date.now() })
  const monitors = await db.monitorsGetAll()
  const activeMonitors = monitors.filter(m => m.active)
  const settings = await getSettings()

  const results = await Promise.allSettled(
    activeMonitors.map(m => runMonitor(m, settings))
  )

  // Collect report entries for batch USH sending
  const reportEntries: ReportEntry[] = []
  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      reportEntries.push(result.value)
    }
  }

  // Send all results in a single batch POST
  if (settings.ush && reportEntries.length > 0) {
    await sendBatchReport(settings.ush, reportEntries, 'usm')
  }

  await db.heartbeatsRollup(Date.now(), settings.retention_mode)
  await updateBadge()
}

function parseHostPort(url: string): { host: string; port: number } {
  // IPv6 bracket notation: [::1]:8080 or [2001:db8::1]
  const ipv6Match = url.match(/^\[(.+)\]:(\d+)$/)
  if (ipv6Match) {
    return { host: ipv6Match[1], port: parseInt(ipv6Match[2], 10) }
  }
  const ipv6NoPort = url.match(/^\[(.+)\]$/)
  if (ipv6NoPort) {
    return { host: ipv6NoPort[1], port: 80 }
  }
  // IPv4 or hostname with optional port
  const basicMatch = url.match(/^(.+):(\d+)$/)
  if (basicMatch) {
    return { host: basicMatch[1], port: parseInt(basicMatch[2], 10) }
  }
  return { host: url, port: 80 }
}

async function runMonitor(monitor: Monitor, settings: AppSettings): Promise<ReportEntry | null> {
  const now = Date.now()

  if (monitor.type === 'push') {
    await checkPushTimeout(monitor, settings, now, notifyIfChanged)
    return null
  }

  let checker: () => ReturnType<typeof checkHttp>
  if (monitor.type === 'dns') {
    if (!settings.doh_enabled) {
      await db.heartbeatsAdd({ monitor_id: monitor.id!, status: 0, ping_ms: 0, message: 'DoH disabled', time: now })
      return null
    }
    checker = () => checkDns(monitor.url, settings.doh_provider, 5_000)
  } else if (monitor.type === 'http-port' || monitor.type === 'tcp') {
    // 'tcp' is the legacy name for 'http-port' (PBI-30). Keep this fallback
    // until all active installations have run the db.tcpRename migration.
    const { host, port } = parseHostPort(monitor.url)
    checker = () => checkHttpPort(host, port, 10_000)
  } else if (monitor.type === 'keyword') {
    checker = () => checkKeyword(monitor.url, monitor.keyword ?? '', monitor.keyword_absent ?? false, 10_000)
  } else if (monitor.type === 'json_query') {
    checker = () => checkJsonQuery(monitor.url, monitor.json_path ?? '$', monitor.expected_value ?? '', 10_000)
  } else if (monitor.type === 'websocket') {
    checker = () => checkWebSocket(monitor.url, 10_000)
  } else {
    checker = () => checkHttp(monitor.url, 10_000)
  }

  let result = await checkWithRetry(checker, MAX_ATTEMPTS, RETRY_DELAY_MS)

  if (result.status === 1 && monitor.max_response_ms && monitor.max_response_ms > 0 && result.ping_ms > monitor.max_response_ms) {
    result = { status: 0, ping_ms: result.ping_ms, message: `response too slow: ${result.ping_ms}ms > ${monitor.max_response_ms}ms` }
  }

  const heartbeat = {
    monitor_id: monitor.id!,
    status: result.status,
    ping_ms: result.ping_ms,
    message: result.message,
    time: now,
  }
  await db.heartbeatsAdd(heartbeat)

  await notifyIfChanged(monitor, result.status, settings)

  return { monitor, heartbeat }
}

async function notifyIfChanged(monitor: Monitor, newStatus: 0 | 1, settings: AppSettings): Promise<void> {
  const maintenances = await db.maintenancesGetAll()
  const now = Date.now()
  const inMaintenance = maintenances.some(m => isInMaintenance(m, monitor.id!, now))
  if (inMaintenance) return

  const recent = await db.heartbeatsRecent(monitor.id!, 2)

  if (recent.length < 2) return
  const prevStatus = recent[1].status

  const sessionKey = `lastNotifiedAt_${monitor.id}`
  const sessionData = await chrome.storage.session.get(sessionKey) as Record<string, number>
  const lastNotifiedAt: number | null = sessionData[sessionKey] ?? null

  if (isRecovery(prevStatus, newStatus)) {
    if (!settings.notify_on_recovery) return
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: chrome.i18n.getMessage('notification_recoveryTitle', monitor.name),
      message: monitor.url,
    })
    await chrome.storage.session.set({ [sessionKey]: null })
    return
  }

  if (prevStatus === newStatus && newStatus === 0) {
    if (!shouldNotify(lastNotifiedAt, settings.notify_re_alert_minutes, Date.now())) return
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: chrome.i18n.getMessage('notification_downBody', monitor.name),
      message: monitor.url,
    })
    await chrome.storage.session.set({ [sessionKey]: Date.now() })
    return
  }

  if (prevStatus !== newStatus && newStatus === 0) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: chrome.i18n.getMessage('notification_downTitle', monitor.name),
      message: monitor.url,
    })
    await chrome.storage.session.set({ [sessionKey]: Date.now() })
  }
}

