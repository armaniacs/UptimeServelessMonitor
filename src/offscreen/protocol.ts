import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'

export type DbRequest =
  | { type: 'monitors.getAll' }
  | { type: 'monitors.getByPushToken'; token: string }
  | { type: 'monitors.add'; payload: Omit<Monitor, 'id'> }
  | { type: 'monitors.update'; id: number; payload: Partial<Monitor> }
  | { type: 'monitors.delete'; id: number }
  | { type: 'monitors.import'; monitors: Omit<Monitor, 'id'>[] }
  | { type: 'heartbeats.add'; payload: Omit<Heartbeat, 'id'> }
  | { type: 'heartbeats.query'; monitor_id: number; since: number; mode: RetentionMode }
  | { type: 'heartbeats.recent'; monitor_id: number; limit: number }
  | { type: 'heartbeats.latestAll' }
  | { type: 'heartbeats.rollup'; now: number; mode: RetentionMode }
  | { type: 'maintenances.getAll' }
  | { type: 'maintenances.add'; payload: Omit<Maintenance, 'id'> }
  | { type: 'maintenances.update'; id: number; payload: Partial<Maintenance> }
  | { type: 'maintenances.delete'; id: number }
  | { type: 'db.migrate'; dexieData: DexieDump }
  | { type: 'db.purge' }
  | { type: 'db.tcpRename' }
  | { type: 'db.ping' }

export type DbResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string }

export interface DexieDump {
  monitors: Monitor[]
  heartbeats: Heartbeat[]
  maintenances: Maintenance[]
}

export interface OffscreenMessage {
  target: 'offscreen'
  requestId: string
  request: DbRequest
}

export interface OffscreenResponse {
  requestId: string
  response: DbResponse
}
