/**
 * SQLite client usable from both the Service Worker and extension pages.
 *
 * - Service Worker: manages the Offscreen Document, sends directly to it.
 * - Extension pages (dashboard, status): ping the SW to wake it and ensure the offscreen
 *   document exists, then send directly to the offscreen (no SW proxy in the hot path).
 */

import type { DbInterface } from './interface'
import type { DbRequest, DbResponse, OffscreenMessage } from '@/offscreen/protocol'
import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'

const _isServiceWorker = typeof ServiceWorkerGlobalScope !== 'undefined' &&
  self instanceof ServiceWorkerGlobalScope

// ── Offscreen lifecycle (SW only) ──────────────────────────────────────────

let _ensureOffscreenPromise: Promise<void> | null = null
let _offscreenReadyResolve: (() => void) | null = null
let _offscreenReadyReject: ((err: Error) => void) | null = null
let _offscreenReadyTimeout: ReturnType<typeof setTimeout> | null = null

function clearOffscreenReadyTimer(): void {
  if (_offscreenReadyTimeout) {
    clearTimeout(_offscreenReadyTimeout)
    _offscreenReadyTimeout = null
  }
}

if (_isServiceWorker) {
  // The Offscreen Document connects on this port once its runtime message listener is ready.
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'offscreen-ready') return
    port.disconnect()
    clearOffscreenReadyTimer()
    _offscreenReadyResolve?.()
    _offscreenReadyResolve = null
    _offscreenReadyReject = null
  })
}

async function _doEnsureOffscreen(): Promise<void> {
  const existing = await chrome.offscreen.hasDocument()
  if (existing) return

  const readyPromise = new Promise<void>((resolve, reject) => {
    _offscreenReadyResolve = resolve
    _offscreenReadyReject = reject
    _offscreenReadyTimeout = setTimeout(() => {
      clearOffscreenReadyTimer()
      _offscreenReadyResolve = null
      _offscreenReadyReject = null
      reject(new Error('[USM db] Offscreen did not become ready in time'))
    }, 10_000)
  })

  try {
    await chrome.offscreen.createDocument({
      url: chrome.runtime.getURL('src/offscreen/index.html'),
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'SQLite OPFS access via Dedicated Worker',
    })
    await readyPromise
  } catch (err) {
    clearOffscreenReadyTimer()
    _offscreenReadyResolve = null
    _offscreenReadyReject = null
    throw err
  }
}

export function ensureOffscreen(): Promise<void> {
  if (!_ensureOffscreenPromise) {
    _ensureOffscreenPromise = _doEnsureOffscreen().catch(err => {
      _ensureOffscreenPromise = null // allow retry on next call
      throw err
    })
  }
  return _ensureOffscreenPromise
}

export function resetOffscreenReady(): void {
  _ensureOffscreenPromise = null
  _ensureViaSwPromise = null
  clearOffscreenReadyTimer()
  _offscreenReadyResolve = null
  _offscreenReadyReject = null
}

// ── Extension-page: wake SW so it creates the offscreen ───────────────────

let _ensureViaSwPromise: Promise<void> | null = null

function ensureOffscreenViaSwPing(): Promise<void> {
  if (!_ensureViaSwPromise) {
    _ensureViaSwPromise = _doEnsureViaSwPing().catch(err => {
      _ensureViaSwPromise = null
      throw err
    })
  }
  return _ensureViaSwPromise
}

async function _doEnsureViaSwPing(): Promise<void> {
  // Use a long-lived port so the SW stays alive while ensureOffscreen() runs async.
  // sendMessage would let the SW be killed before it can respond.
  return new Promise<void>((resolve, reject) => {
    const port = chrome.runtime.connect({ name: 'ensure-offscreen' })
    const timer = setTimeout(() => {
      port.disconnect()
      reject(new Error('[USM db] SW did not respond to ensure-offscreen in time'))
    }, 15_000)
    port.onMessage.addListener((msg: { ok: boolean; error?: string }) => {
      clearTimeout(timer)
      port.disconnect()
      if (msg?.ok) resolve()
      else reject(new Error(`[USM db] ensure-offscreen failed: ${msg?.error}`))
    })
    port.onDisconnect.addListener(() => {
      clearTimeout(timer)
      // SW was killed before it could respond — don't mark as done, caller should retry
      reject(new Error('[USM db] SW disconnected before ensure-offscreen completed'))
    })
  })
}

// ── Core send (to offscreen directly) ─────────────────────────────────────

let _reqCounter = 0
const DEFAULT_SEND_TIMEOUT_MS = 10_000
const PING_TIMEOUT_MS = 5_000
const MAX_RECOVERY_ATTEMPTS = 3
const GRACE_PERIOD_MS = 1_000

// Shared recovery promise to prevent N concurrent timeouts from triggering
// N separate Offscreen recreations. All concurrent callers wait for the same
// recovery operation.
let _recoveryPromise: Promise<void> | null = null

async function recoverOffscreen(): Promise<void> {
  if (_recoveryPromise) return _recoveryPromise
  _recoveryPromise = (async () => {
    try {
      if (await chrome.offscreen.hasDocument()) {
        await chrome.offscreen.closeDocument()
      }
    } catch (err) {
      console.warn('[USM db] closeDocument failed during recovery', err)
    }
    resetOffscreenReady()
    await ensureOffscreen()
  })()
  try {
    await _recoveryPromise
  } finally {
    _recoveryPromise = null
  }
}

async function sendToOffscreenWithTimeout<T>(
  request: DbRequest,
  timeoutMs: number,
): Promise<DbResponse<T> | undefined> {
  const requestId = `usm-${++_reqCounter}-${Date.now()}`
  const msg: OffscreenMessage = { target: 'offscreen', requestId, request }

  const timeoutPromise = new Promise<undefined>((_, reject) => {
    setTimeout(() => reject(new Error('[USM db] Offscreen message timeout')), timeoutMs)
  })

  try {
    return await Promise.race([
      chrome.runtime.sendMessage(msg) as Promise<DbResponse<T> | undefined>,
      timeoutPromise,
    ])
  } catch {
    return undefined
  }
}

async function sendToOffscreen<T>(request: DbRequest, attempt = 0): Promise<T> {
  const response = await sendToOffscreenWithTimeout<T>(request, DEFAULT_SEND_TIMEOUT_MS)
  if (!response) {
    if (attempt < 1) {
      // The offscreen message channel may have been torn down; re-verify once.
      // Use the same ensure path as the original caller (SW vs extension page).
      resetOffscreenReady()
      if (_isServiceWorker) {
        await ensureOffscreen()
      } else {
        await ensureOffscreenViaSwPing()
      }
      return sendToOffscreen<T>(request, attempt + 1)
    }
    throw new Error('[USM db] No response from Offscreen (receiver not ready)')
  }
  if (!response.ok) {
    throw new Error(`[USM db] ${request.type} failed: ${response.error}`)
  }
  return response.data
}

/**
 * Sends a lightweight ping to the Offscreen Worker and attempts to recover
 * (close + recreate the Offscreen Document) when the ping times out.
 *
 * Recovery flow:
 * 1. Ping times out → wait GRACE_PERIOD_MS (1s) → retry ping (handles transient congestion)
 * 2. If still failing → shared recoverOffscreen() (prevents N concurrent recreations)
 * 3. After MAX_RECOVERY_ATTEMPTS failures → record to chrome.storage.session
 *
 * Recovery is only performed in the Service Worker by default. Extension pages
 * rely on the SW's ensure-offscreen path instead. Tests can opt into recovery
 * via `allowRecovery`.
 *
 * @returns true when the Offscreen Worker responded to ping, false otherwise.
 */
export async function pingOffscreen(
  timeoutMs = PING_TIMEOUT_MS,
  recoveryAttempt = 0,
  allowRecovery = _isServiceWorker,
): Promise<boolean> {
  const response = await sendToOffscreenWithTimeout<string>({ type: 'db.ping' }, timeoutMs)
  if (response?.ok && response.data === 'pong') {
    // Ping succeeded — clear any recorded failure count
    if (_isServiceWorker) {
      await chrome.storage.session.set({ offscreenRecoveryFailures: 0 }).catch(() => {})
    }
    return true
  }

  if (!allowRecovery || recoveryAttempt >= MAX_RECOVERY_ATTEMPTS) {
    // Record persistent failure
    if (_isServiceWorker && recoveryAttempt >= MAX_RECOVERY_ATTEMPTS) {
      const data = await chrome.storage.session.get('offscreenRecoveryFailures') as Record<string, number>
      const count = (data.offscreenRecoveryFailures ?? 0) + 1
      await chrome.storage.session.set({ offscreenRecoveryFailures: count }).catch(() => {})
      console.warn(`[USM db] offscreen recovery failed ${count} consecutive time(s)`)
    }
    return false
  }

  // Grace period: wait before destructive recovery to handle transient congestion
  if (recoveryAttempt === 0) {
    console.warn('[USM db] ping timed out, waiting grace period before recovery')
    await new Promise(resolve => setTimeout(resolve, GRACE_PERIOD_MS))
    const retry = await sendToOffscreenWithTimeout<string>({ type: 'db.ping' }, timeoutMs)
    if (retry?.ok && retry.data === 'pong') return true
  }

  console.warn('[USM db] ping timed out, attempting offscreen recovery', recoveryAttempt + 1)

  try {
    await recoverOffscreen()
  } catch (err) {
    console.warn('[USM db] offscreen recreation failed', err)
    return false
  }

  return pingOffscreen(timeoutMs, recoveryAttempt + 1, allowRecovery)
}

async function send<T>(request: DbRequest): Promise<T> {
  if (_isServiceWorker) {
    await ensureOffscreen()
  } else {
    await ensureOffscreenViaSwPing()
  }
  return sendToOffscreen<T>(request)
}

// ── Public client ──────────────────────────────────────────────────────────

export const sqliteClient: DbInterface = {
  monitorsGetAll: () => send<Monitor[]>({ type: 'monitors.getAll' }),
  monitorsGetByPushToken: (token) => send<Monitor | null>({ type: 'monitors.getByPushToken', token }),
  monitorsAdd: (monitor) => send<Monitor>({ type: 'monitors.add', payload: monitor }),
  monitorsUpdate: (id, patch) => send<void>({ type: 'monitors.update', id, payload: patch }),
  monitorsDelete: (id) => send<void>({ type: 'monitors.delete', id }),
  heartbeatsAdd: (heartbeat) => send<Heartbeat>({ type: 'heartbeats.add', payload: heartbeat }),
  heartbeatsQuery: (monitor_id, since, mode) =>
    send<Heartbeat[]>({ type: 'heartbeats.query', monitor_id, since, mode }),
  heartbeatsRecent: (monitor_id, limit) =>
    send<Heartbeat[]>({ type: 'heartbeats.recent', monitor_id, limit }),
  heartbeatsLatestAll: () =>
    send<Heartbeat[]>({ type: 'heartbeats.latestAll' }),
  heartbeatsRollup: (now, mode) =>
    send<void>({ type: 'heartbeats.rollup', now, mode }),
  monitorsImport: (monitors: Omit<Monitor, 'id'>[]) =>
    send<{ count: number }>({ type: 'monitors.import', monitors }),
  dbPurge: () => send<void>({ type: 'db.purge' }),
  dbTcpRename: () => send<number>({ type: 'db.tcpRename' }),
  dbMigrate: (dexieData) =>
    send<{ monitors: number; heartbeats: number; maintenances: number }>(
      { type: 'db.migrate', dexieData }
    ),
  maintenancesGetAll: () => send<Maintenance[]>({ type: 'maintenances.getAll' }),
  maintenancesAdd: (maintenance) =>
    send<Maintenance>({ type: 'maintenances.add', payload: maintenance }),
  maintenancesUpdate: (id, patch) =>
    send<void>({ type: 'maintenances.update', id, payload: patch }),
  maintenancesDelete: (id) => send<void>({ type: 'maintenances.delete', id }),
}
