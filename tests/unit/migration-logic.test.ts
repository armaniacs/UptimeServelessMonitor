/**
 * Tests migration logic (runMigrationIfNeeded) with mocked chrome and Dexie.
 * Uses fake-indexeddb (from tests/setup.ts) for the Dexie side.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { UsmDatabase } from '@/db/schema'

// Minimal chrome mock for this test
const storedFlags: Record<string, unknown> = {}
const sentMessages: unknown[] = []

vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: (key: string) => Promise.resolve({ [key]: storedFlags[key] }),
      set: (obj: Record<string, unknown>) => {
        Object.assign(storedFlags, obj)
        return Promise.resolve()
      },
    },
  },
  offscreen: {
    Reason: { WORKERS: 'WORKERS' },
    hasDocument: vi.fn(() => Promise.resolve(true)),
    createDocument: vi.fn(() => Promise.resolve()),
  },
  runtime: {
    sendMessage: (msg: unknown) => {
      sentMessages.push(msg)
      // Simulate successful migration response
      return Promise.resolve({ ok: true, data: { monitors: 0, heartbeats: 0, maintenances: 0 } })
    },
    connect: vi.fn(() => ({
      disconnect: vi.fn(),
      onMessage: {
        addListener: vi.fn((cb: (msg: { ok: boolean; error?: string }) => void) => {
          cb({ ok: true })
        }),
      },
      onDisconnect: {
        addListener: vi.fn(),
      },
    })),
  },
})

describe('runMigrationIfNeeded', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.keys(storedFlags).forEach(k => delete storedFlags[k])
    sentMessages.length = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns already-done if flag is set', async () => {
    storedFlags['migration_v1_done'] = true
    const { runMigrationIfNeeded } = await import('@/db/migration')
    const result = await runMigrationIfNeeded()
    expect(result).toBe('already-done')
    expect(sentMessages).toHaveLength(0)
  })

  it('returns skipped-empty for empty Dexie DB', async () => {
    const { runMigrationIfNeeded } = await import('@/db/migration')
    const result = await runMigrationIfNeeded()
    expect(result).toBe('skipped-empty')
    expect(storedFlags['migration_v1_done']).toBe(true)
    expect(sentMessages).toHaveLength(0)
  })

  it('sends db.migrate message when Dexie has data', async () => {
    const dexie = new UsmDatabase()
    await dexie.monitors.add({ name: 'test', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true })

    const { runMigrationIfNeeded } = await import('@/db/migration')
    const result = await runMigrationIfNeeded()
    expect(result).toBe('migrated')
    expect(storedFlags['migration_v1_done']).toBe(true)
    expect(sentMessages).toHaveLength(1)

    const msg = sentMessages[0] as Record<string, unknown>
    expect(msg.target).toBe('offscreen')
    const request = msg.request as Record<string, unknown>
    expect(request.type).toBe('db.migrate')
    const dump = request.dexieData as { monitors: unknown[] }
    expect(dump.monitors).toHaveLength(1)
  })

  it('does not set flag if migration sendMessage fails', async () => {
    const dexie = new UsmDatabase()
    await dexie.monitors.add({ name: 'fail-test', type: 'http', url: 'https://y.com', hash_mode: 'path', interval_sec: 60, active: true })

    vi.spyOn(chrome.runtime, 'sendMessage').mockResolvedValueOnce({ ok: false, error: 'OPFS unavailable' })

    const { runMigrationIfNeeded } = await import('@/db/migration')
    await expect(runMigrationIfNeeded()).rejects.toThrow('db.migrate failed')
    expect(storedFlags['migration_v1_done']).toBeUndefined()
  })

  it('renames legacy tcp type to http-port during migration', async () => {
    const dexie = new UsmDatabase()
    await dexie.monitors.add({ name: 'legacy-tcp', type: 'tcp' as any, url: 'example.com:8080', hash_mode: 'path', interval_sec: 60, active: true })

    const { runMigrationIfNeeded } = await import('@/db/migration')
    await runMigrationIfNeeded()

    expect(sentMessages).toHaveLength(1)
    const msg = sentMessages[0] as Record<string, unknown>
    const request = msg.request as Record<string, unknown>
    const dump = request.dexieData as { monitors: Array<{ name: string; type: string }> }
    const legacyMonitor = dump.monitors.find(m => m.name === 'legacy-tcp')
    expect(legacyMonitor?.type).toBe('http-port')
  })
})
