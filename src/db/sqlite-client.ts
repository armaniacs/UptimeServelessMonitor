/**
 * SW-side SQLite client.
 * Sends DbRequests to the Offscreen Document via chrome.runtime.sendMessage,
 * which forwards them to the Dedicated Worker running SQLite + OPFS.
 */

import type { DbInterface } from './interface'
import type { DbRequest, DbResponse, OffscreenMessage } from '@/offscreen/protocol'
import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'

let _offscreenReady = false

async function ensureOffscreen(): Promise<void> {
  if (_offscreenReady) return

  // Check if already created
  const existing = await chrome.offscreen.hasDocument()
  if (!existing) {
    await chrome.offscreen.createDocument({
      url: chrome.runtime.getURL('src/offscreen/index.html'),
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: 'SQLite OPFS access via Dedicated Worker',
    })
  }
  _offscreenReady = true
}

let _reqCounter = 0

async function send<T>(request: DbRequest): Promise<T> {
  await ensureOffscreen()

  const requestId = `usm-${++_reqCounter}-${Date.now()}`
  const msg: OffscreenMessage = { target: 'offscreen', requestId, request }

  const response = await chrome.runtime.sendMessage(msg) as DbResponse<T>
  if (!response.ok) {
    throw new Error(`[USM db] ${request.type} failed: ${response.error}`)
  }
  return response.data
}

export const sqliteClient: DbInterface = {
  monitorsGetAll: () => send<Monitor[]>({ type: 'monitors.getAll' }),

  monitorsAdd: (monitor) => send<Monitor>({ type: 'monitors.add', payload: monitor }),

  monitorsUpdate: (id, patch) => send<void>({ type: 'monitors.update', id, payload: patch }),

  monitorsDelete: (id) => send<void>({ type: 'monitors.delete', id }),

  heartbeatsAdd: (heartbeat) => send<Heartbeat>({ type: 'heartbeats.add', payload: heartbeat }),

  heartbeatsQuery: (monitor_id, since, mode) =>
    send<Heartbeat[]>({ type: 'heartbeats.query', monitor_id, since, mode }),

  heartbeatsRecent: (monitor_id, limit) =>
    send<Heartbeat[]>({ type: 'heartbeats.recent', monitor_id, limit }),

  heartbeatsRollup: (now, mode) =>
    send<void>({ type: 'heartbeats.rollup', now, mode }),

  maintenancesGetAll: () => send<Maintenance[]>({ type: 'maintenances.getAll' }),

  maintenancesAdd: (maintenance) =>
    send<Maintenance>({ type: 'maintenances.add', payload: maintenance }),

  maintenancesUpdate: (id, patch) =>
    send<void>({ type: 'maintenances.update', id, payload: patch }),

  maintenancesDelete: (id) => send<void>({ type: 'maintenances.delete', id }),
}

export function resetOffscreenReady(): void {
  _offscreenReady = false
}
