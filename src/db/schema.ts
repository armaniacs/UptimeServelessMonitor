import Dexie, { type EntityTable } from 'dexie'
import type { Monitor, Heartbeat, Maintenance } from '@/shared/types'

export class UsmDatabase extends Dexie {
  monitors!: EntityTable<Monitor, 'id'>
  heartbeats!: EntityTable<Heartbeat, 'id'>
  maintenances!: EntityTable<Maintenance, 'id'>

  constructor() {
    super('UptimeServerlessMonitor')
    this.version(1).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
    })
    // version 2: adds optional `tags` field to monitors (Dexie stores non-indexed fields without schema change, but bumping version marks the migration)
    this.version(2).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
    })
    // version 3: adds maintenances table for PBI-17
    this.version(3).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
      maintenances: '++id',
    })
  }
}
