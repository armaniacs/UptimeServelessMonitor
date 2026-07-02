/**
 * Integration tests for src/offscreen/worker.ts
 *
 * Mocks OPFS storage so the worker can run in jsdom/Node using in-memory SQLite.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useMemoryStorage } from '@subframe7536/sqlite-wasm'
import { resolve } from 'path'
import { pathToFileURL } from 'url'
import { handle, resetWorkerDb } from '@/offscreen/worker'
import type { DbRequest, DbResponse } from '@/offscreen/protocol'

const WASM_URL = pathToFileURL(resolve('node_modules/@subframe7536/sqlite-wasm/dist/wa-sqlite.wasm')).href

vi.mock('@subframe7536/sqlite-wasm', async (importOriginal) => {
  const original = await importOriginal<typeof import('@subframe7536/sqlite-wasm')>()
  return {
    ...original,
    isOpfsSupported: vi.fn(() => Promise.resolve(true)),
  }
})

vi.mock('@subframe7536/sqlite-wasm/opfs', () => ({
  useOpfsStorage: vi.fn(() => useMemoryStorage({ url: WASM_URL })),
}))

describe('offscreen worker handle', () => {
  beforeEach(() => {
    resetWorkerDb()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function ok<T>(res: DbResponse): Promise<T> {
    expect(res.ok).toBe(true)
    return (res as { data: T }).data
  }

  it('db.ping は pong を返す', async () => {
    const res = await handle({ type: 'db.ping' })
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.data).toBe('pong')
  })

  it('monitors.add / getAll / update / delete', async () => {
    const created = await ok<{ id: number; name: string }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'Test',
          type: 'http',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )
    expect(created.id).toBeGreaterThan(0)
    expect(created.name).toBe('Test')

    const list = await ok<{ id: number; name: string }[]>(await handle({ type: 'monitors.getAll' }))
    expect(list).toHaveLength(1)

    const updateRes = await handle({ type: 'monitors.update', id: created.id, payload: { name: 'Updated' } })
    expect(updateRes.ok).toBe(true)

    const list2 = await ok<{ name: string }[]>(await handle({ type: 'monitors.getAll' }))
    expect(list2[0].name).toBe('Updated')

    const deleteRes = await handle({ type: 'monitors.delete', id: created.id })
    expect(deleteRes.ok).toBe(true)

    const list3 = await ok<unknown[]>(await handle({ type: 'monitors.getAll' }))
    expect(list3).toHaveLength(0)
  })

  it('monitors.add は tags / keyword_absent / max_response_ms を正しく保存・復元する', async () => {
    const created = await ok<{ id: number; tags: string[]; keyword_absent: boolean; max_response_ms: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'Tagged',
          type: 'keyword',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
          keyword: 'hello',
          keyword_absent: true,
          max_response_ms: 500,
          tags: ['prod', 'api'],
        },
      })
    )
    expect(created.tags).toEqual(['prod', 'api'])
    expect(created.keyword_absent).toBe(true)
    expect(created.max_response_ms).toBe(500)

    const list = await ok<{ tags: string[]; keyword: string; keyword_absent: boolean; max_response_ms: number }[]>(
      await handle({ type: 'monitors.getAll' })
    )
    expect(list[0].tags).toEqual(['prod', 'api'])
    expect(list[0].keyword).toBe('hello')
    expect(list[0].keyword_absent).toBe(true)
    expect(list[0].max_response_ms).toBe(500)
  })

  it('monitors.update は tags を JSON シリアライズする', async () => {
    const created = await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'T',
          type: 'http',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const updateRes = await handle({ type: 'monitors.update', id: created.id, payload: { tags: ['x'] } })
    expect(updateRes.ok).toBe(true)

    const list = await ok<{ tags: string[] }[]>(await handle({ type: 'monitors.getAll' }))
    expect(list[0].tags).toEqual(['x'])
  })

  it('heartbeats.add / recent / query', async () => {
    const monitor = await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'HB',
          type: 'http',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const now = Date.now()
    const addRes = await handle({
      type: 'heartbeats.add',
      payload: {
        monitor_id: monitor.id,
        status: 1,
        ping_ms: 100,
        message: 'ok',
        time: now,
      },
    })
    expect(addRes.ok).toBe(true)

    const recent = await ok<{ monitor_id: number; status: number }[]>(
      await handle({ type: 'heartbeats.recent', monitor_id: monitor.id, limit: 1 })
    )
    expect(recent).toHaveLength(1)
    expect(recent[0].status).toBe(1)

    const query = await ok<{ time: number }[]>(
      await handle({ type: 'heartbeats.query', monitor_id: monitor.id, since: now - 1000, mode: 'compact' })
    )
    expect(query).toHaveLength(1)
  })

  it('maintenances.add / getAll / update / delete', async () => {
    const created = await ok<{ id: number; monitor_ids: number[] }>(
      await handle({
        type: 'maintenances.add',
        payload: {
          title: 'Maintenance',
          monitor_ids: [1, 2],
          type: 'once',
          start_at: Date.now(),
          end_at: Date.now() + 3600_000,
        },
      })
    )
    expect(created.monitor_ids).toEqual([1, 2])

    const updateRes = await handle({ type: 'maintenances.update', id: created.id, payload: { title: 'Updated' } })
    expect(updateRes.ok).toBe(true)

    const list = await ok<{ title: string }[]>(await handle({ type: 'maintenances.getAll' }))
    expect(list[0].title).toBe('Updated')

    const deleteRes = await handle({ type: 'maintenances.delete', id: created.id })
    expect(deleteRes.ok).toBe(true)

    const list2 = await ok<unknown[]>(await handle({ type: 'maintenances.getAll' }))
    expect(list2).toHaveLength(0)
  })

  it('heartbeats.rollup は 7日超の生データを hourly に集約する（compact）', async () => {
    const monitor = await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'Rollup',
          type: 'http',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const now = Date.now()
    const base = now - 8 * 24 * 60 * 60 * 1000
    for (let i = 0; i < 5; i++) {
      const res = await handle({
        type: 'heartbeats.add',
        payload: {
          monitor_id: monitor.id,
          status: 1,
          ping_ms: 100,
          message: 'ok',
          time: base + i * 60_000,
        },
      })
      expect(res.ok).toBe(true)
    }

    const rollupRes = await handle({ type: 'heartbeats.rollup', now, mode: 'compact' })
    expect(rollupRes.ok).toBe(true)

    const query = await ok<{ message: string }[]>(
      await handle({
        type: 'heartbeats.query',
        monitor_id: monitor.id,
        since: now - 30 * 24 * 60 * 60 * 1000,
        mode: 'compact',
      })
    )
    expect(query.some(r => r.message === 'hourly')).toBe(true)
  })

  it('heartbeats.rollup は extended モードで daily / weekly に集約する', async () => {
    const monitor = await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'RollupExt',
          type: 'http',
          url: 'https://example.com',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const now = Date.now()
    const DAY = 24 * 60 * 60 * 1000
    const HOUR = 60 * 60 * 1000

    // 91日前の hourly 相当データを作成するために生データを追加 → ロールアップ
    const base91 = now - 91 * DAY
    for (let i = 0; i < 2; i++) {
      const res = await handle({
        type: 'heartbeats.add',
        payload: {
          monitor_id: monitor.id,
          status: 1,
          ping_ms: 100,
          message: 'ok',
          time: base91 + i * HOUR,
        },
      })
      expect(res.ok).toBe(true)
    }

    const rollupRes = await handle({ type: 'heartbeats.rollup', now, mode: 'extended' })
    expect(rollupRes.ok).toBe(true)

    const query = await ok<{ message: string }[]>(
      await handle({
        type: 'heartbeats.query',
        monitor_id: monitor.id,
        since: now - 100 * DAY,
        mode: 'extended',
      })
    )
    expect(query.some(r => r.message === 'daily')).toBe(true)
  })

  it('db.migrate は Dexie データをアトミックに移行する', async () => {
    const now = Date.now()
    const migrateRes = await handle({
      type: 'db.migrate',
      dexieData: {
        monitors: [
          {
            id: 10,
            name: 'Migrated',
            type: 'http',
            url: 'https://example.com',
            hash_mode: 'path',
            interval_sec: 60,
            active: true,
          },
        ],
        heartbeats: [{ id: 20, monitor_id: 10, status: 1, ping_ms: 100, message: 'ok', time: now }],
        maintenances: [
          { id: 30, title: 'MigratedMaint', monitor_ids: [10], type: 'once', start_at: now, end_at: now + 1000 },
        ],
      },
    })
    expect(migrateRes.ok).toBe(true)
    if (migrateRes.ok) {
      expect(migrateRes.data).toEqual({ monitors: 1, heartbeats: 1, maintenances: 1 })
    }

    const monitors = await ok<{ id: number }[]>(await handle({ type: 'monitors.getAll' }))
    expect(monitors).toHaveLength(1)
    expect(monitors[0].id).toBe(10)

    const heartbeats = await ok<unknown[]>(await handle({ type: 'heartbeats.recent', monitor_id: 10, limit: 1 }))
    expect(heartbeats).toHaveLength(1)
  })

  it('db.tcpRename は type=tcp のモニターを http-port に変換する', async () => {
    await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'Legacy TCP',
          type: 'tcp' as any,
          url: 'example.com:8080',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const renamed = await ok<number>(await handle({ type: 'db.tcpRename' }))
    expect(renamed).toBe(1)

    const monitors = await ok<{ type: string }[]>(await handle({ type: 'monitors.getAll' }))
    expect(monitors[0].type).toBe('http-port')

    // 冪等: 2回目は 0 件
    const renamed2 = await ok<number>(await handle({ type: 'db.tcpRename' }))
    expect(renamed2).toBe(0)
  })

  it('rowToMonitor は残存する tcp タイプを読み出し時に http-port に正規化する', async () => {
    // Insert a raw 'tcp' row bypassing the type-safe add handler.
    await ok<{ id: number }>(
      await handle({
        type: 'monitors.add',
        payload: {
          name: 'Raw TCP',
          type: 'tcp' as any,
          url: 'example.com:8080',
          hash_mode: 'path',
          interval_sec: 60,
          active: true,
        },
      })
    )

    const monitors = await ok<{ type: string }[]>(await handle({ type: 'monitors.getAll' }))
    expect(monitors[0].type).toBe('http-port')
  })

  it('未知のリクエストタイプはエラーを返す', async () => {
    const res = await handle({ type: 'unknown.type' } as unknown as DbRequest)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toContain('Unknown request type')
  })

  it('self.onmessage ラッパーが handle を呼び出す', async () => {
    return new Promise<void>((resolve) => {
      const spy = vi.spyOn(self, 'postMessage').mockImplementation((data: any) => {
        if (data.response?.ok && data.response.data === 'pong') {
          spy.mockRestore()
          resolve()
        }
      })
      self.onmessage!(new MessageEvent('message', { data: { requestId: 'ping-test', request: { type: 'db.ping' } } }))
    })
  })

  it('db.ping は直列化キューをバイパスする', async () => {
    return new Promise<void>((resolve) => {
      const responses: DbResponse[] = []
      const spy = vi.spyOn(self, 'postMessage').mockImplementation((data: any) => {
        responses.push(data.response)
        if (responses.length === 2) {
          spy.mockRestore()
          expect(responses.every(r => r.ok && r.data === 'pong')).toBe(true)
          resolve()
        }
      })
      self.onmessage!(new MessageEvent('message', { data: { requestId: 'p1', request: { type: 'db.ping' } } }))
      self.onmessage!(new MessageEvent('message', { data: { requestId: 'p2', request: { type: 'db.ping' } } }))
    })
  })

  it('並行リクエストは直列化されて一貫した状態を返す', async () => {
    // Set up an initial monitor so an intermediate empty state would be observable.
    const initial = await ok<{ id: number }>(await handle({
      type: 'monitors.add',
      payload: {
        name: 'Initial',
        type: 'http',
        url: 'https://example.com',
        hash_mode: 'path',
        interval_sec: 60,
        active: true,
      },
    }))

    const responses: Array<{ requestId: string; response: DbResponse }> = []
    const spy = vi.spyOn(self, 'postMessage').mockImplementation((data: any) => {
      responses.push(data)
    })

    // Fire migrate and getAll concurrently through the onmessage wrapper.
    const migrateRequest: DbRequest = {
      type: 'db.migrate',
      dexieData: {
        monitors: [{ id: 99, name: 'Migrated', type: 'http', url: 'https://migrated.example.com', hash_mode: 'path', interval_sec: 60, active: true }],
        heartbeats: [],
        maintenances: [],
      },
    }

    self.onmessage!(new MessageEvent('message', { data: { requestId: 'mig', request: migrateRequest } }))
    self.onmessage!(new MessageEvent('message', { data: { requestId: 'get', request: { type: 'monitors.getAll' } } }))

    // Wait for both to complete.
    await vi.waitFor(() => {
      expect(responses.length).toBe(2)
    }, { timeout: 5000 })

    spy.mockRestore()

    const getAllResponse = responses.find(r => r.requestId === 'get')?.response
    expect(getAllResponse?.ok).toBe(true)
    const list = (getAllResponse as { data: { id: number; name: string }[] }).data
    // With serialization, getAll sees either the initial monitor or the migrated monitor,
    // never the intermediate empty state between migrate's DELETE and INSERT.
    expect(list.length).toBeGreaterThan(0)
    const names = list.map(m => m.name)
    expect(names).toSatisfy((ns: string[]) =>
      ns.includes('Initial') || ns.includes('Migrated')
    )
  })
})
