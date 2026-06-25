import { db } from '@/db'
import { pruneHeartbeats } from '@/db/cleanup'
import { checkHttp, checkDns, checkTcp, checkKeyword, checkJsonQuery } from './monitor'
import { checkWithRetry } from './retry'
import { sendReport } from './reporter'
import { updateBadge } from './badge'
import type { Monitor, AppSettings } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'

const ALARM_NAME = 'usm-tick'
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 5_000
const COOLDOWN_MS = 30_000

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
})

// 再読み込み・Chrome起動・suspend復帰時に即時実行（30秒クールダウン）
chrome.alarms.get(ALARM_NAME, alarm => {
  if (!alarm) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
  }
})
runIfCooledDown()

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
  await runMonitoringCycle()
})

// ダッシュボードからの即時実行リクエスト（新規モニター登録時など）
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'run-now') {
    void runMonitoringCycle()
  }
})

async function runIfCooledDown(): Promise<void> {
  const { lastRunAt } = await chrome.storage.session.get('lastRunAt') as { lastRunAt?: number }
  if (lastRunAt && Date.now() - lastRunAt < COOLDOWN_MS) return
  await runMonitoringCycle()
}

async function runMonitoringCycle(): Promise<void> {
  await chrome.storage.session.set({ lastRunAt: Date.now() })
  const monitors = await db.monitors.filter(m => m.active === true).toArray()
  const settings = await getSettings()
  await Promise.allSettled(monitors.map(m => runMonitor(m, settings)))
  await pruneHeartbeats(db)
  await updateBadge()
}

async function runMonitor(monitor: Monitor, settings: AppSettings): Promise<void> {
  const now = Date.now()

  let checker: () => ReturnType<typeof checkHttp>
  if (monitor.type === 'dns') {
    if (!settings.doh_enabled) {
      await db.heartbeats.add({ monitor_id: monitor.id!, status: 0, ping_ms: 0, message: 'DoH disabled', time: now })
      return
    }
    checker = () => checkDns(monitor.url, settings.doh_provider, 5_000)
  } else if (monitor.type === 'tcp') {
    const [host, portStr] = monitor.url.split(':')
    const port = parseInt(portStr ?? '80', 10)
    checker = () => checkTcp(host, port, 10_000)
  } else if (monitor.type === 'keyword') {
    checker = () => checkKeyword(monitor.url, monitor.keyword ?? '', monitor.keyword_absent ?? false, 10_000)
  } else if (monitor.type === 'json_query') {
    checker = () => checkJsonQuery(monitor.url, monitor.json_path ?? '$', monitor.expected_value ?? '', 10_000)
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
  await db.heartbeats.add(heartbeat)

  await notifyIfChanged(monitor, result.status)

  if (settings.ush) {
    await sendReport(settings.ush, monitor, heartbeat, 'usm')
  }
}

async function notifyIfChanged(monitor: Monitor, newStatus: 0 | 1): Promise<void> {
  const recent = await db.heartbeats
    .where('monitor_id')
    .equals(monitor.id!)
    .reverse()
    .limit(2)
    .toArray()

  if (recent.length < 2) return
  const prevStatus = recent[1].status
  if (prevStatus === newStatus) return

  const title =
    newStatus === 1
      ? `✅ ${monitor.name} が復旧しました`
      : `🔴 ${monitor.name} がダウンしました`

  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title,
    message: monitor.url,
  })
}

async function getSettings(): Promise<AppSettings> {
  return new Promise(resolve => {
    chrome.storage.local.get('settings', result => {
      resolve({ ...DEFAULT_SETTINGS, ...(result['settings'] ?? {}) })
    })
  })
}
