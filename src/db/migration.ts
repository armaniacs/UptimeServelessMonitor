/**
 * One-time migration from Dexie (IndexedDB) to SQLite (OPFS).
 *
 * Migration flow (called at SW startup):
 *  1. Check chrome.storage.local for migration_v1_done flag
 *  2. If done → return 'already-done'
 *  3. Open Dexie, read all tables
 *  4. If Dexie is empty and flag unset → no migration needed, set flag
 *  5. Send all data to Offscreen via sqliteClient (single atomic transaction)
 *  6. On success → set flag; on failure → throw (SW continues on Dexie)
 */

import { UsmDatabase } from './schema'
import { sqliteClient } from './sqlite-client'
import { normalizeMonitorType } from '@/shared/types'
import type { DexieDump } from '@/offscreen/protocol'

const MIGRATION_FLAG = 'migration_v1_done'

async function isMigrationDone(): Promise<boolean> {
  const result = await chrome.storage.local.get(MIGRATION_FLAG) as Record<string, boolean>
  return result[MIGRATION_FLAG] === true
}

async function setMigrationDone(): Promise<void> {
  await chrome.storage.local.set({ [MIGRATION_FLAG]: true })
}

async function readDexie(): Promise<DexieDump> {
  const dexie = new UsmDatabase()
  const [rawMonitors, heartbeats, maintenances] = await Promise.all([
    dexie.monitors.toArray(),
    dexie.heartbeats.toArray(),
    dexie.maintenances.toArray(),
  ])
  // Legacy monitor type 'tcp' was renamed to 'http-port' (PBI-30).
  const monitors = rawMonitors.map(m => ({ ...m, type: normalizeMonitorType(m.type) }))
  return { monitors, heartbeats, maintenances }
}

export type MigrationResult =
  | 'already-done'
  | 'migrated'
  | 'skipped-empty'

export async function runMigrationIfNeeded(): Promise<MigrationResult> {
  if (await isMigrationDone()) return 'already-done'

  const dump = await readDexie()
  const isEmpty = dump.monitors.length === 0 && dump.heartbeats.length === 0 && dump.maintenances.length === 0

  if (isEmpty) {
    await setMigrationDone()
    return 'skipped-empty'
  }

  // sqliteClient.dbMigrate ensures Offscreen exists before sending
  await sqliteClient.dbMigrate(dump)
  await setMigrationDone()
  return 'migrated'
}
