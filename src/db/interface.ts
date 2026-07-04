import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'
import type { DexieDump } from '@/offscreen/protocol'

export interface DbInterface {
  // monitors
  monitorsGetAll(): Promise<Monitor[]>
  monitorsGetByPushToken(token: string): Promise<Monitor | null>
  monitorsAdd(monitor: Omit<Monitor, 'id'>): Promise<Monitor>
  monitorsUpdate(id: number, patch: Partial<Monitor>): Promise<void>
  monitorsDelete(id: number): Promise<void>

  // heartbeats
  heartbeatsAdd(heartbeat: Omit<Heartbeat, 'id'>): Promise<Heartbeat>
  heartbeatsQuery(monitor_id: number, since: number, mode: RetentionMode): Promise<Heartbeat[]>
  heartbeatsRecent(monitor_id: number, limit: number): Promise<Heartbeat[]>
  heartbeatsRollup(now: number, mode: RetentionMode): Promise<void>

  // bulk operations
  monitorsImport(monitors: Omit<Monitor, 'id'>[]): Promise<{ count: number }>
  dbPurge(): Promise<void>
  dbTcpRename(): Promise<number>
  dbMigrate(dexieData: DexieDump): Promise<{ monitors: number; heartbeats: number; maintenances: number }>

  // maintenances
  maintenancesGetAll(): Promise<Maintenance[]>
  maintenancesAdd(maintenance: Omit<Maintenance, 'id'>): Promise<Maintenance>
  maintenancesUpdate(id: number, patch: Partial<Maintenance>): Promise<void>
  maintenancesDelete(id: number): Promise<void>
}
