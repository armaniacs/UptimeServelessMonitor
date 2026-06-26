import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '@/db'
import { handlePushHeartbeat, checkPushTimeout } from '@/background/push'
import type { Monitor, AppSettings } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'

const baseMonitor: Omit<Monitor, 'id' | 'type' | 'push_token'> = {
  name: 'batch-job',
  url: '',
  hash_mode: 'path',
  interval_sec: 300,
  active: true,
}

async function addPushMonitor(token: string): Promise<number> {
  return db.monitors.add({ ...baseMonitor, type: 'push', push_token: token })
}

describe('handlePushHeartbeat', () => {
  beforeEach(async () => {
    await db.monitors.clear()
    await db.heartbeats.clear()
  })

  it('正しいトークンでPushを受信すると heartbeat status=1 が記録される', async () => {
    const id = await addPushMonitor('token-abc')

    await handlePushHeartbeat('token-abc')

    const hb = await db.heartbeats.where('monitor_id').equals(id).first()
    expect(hb?.status).toBe(1)
    expect(hb?.message).toBe('push received')
  })

  it('不正なトークンは無視される', async () => {
    await addPushMonitor('token-abc')

    await handlePushHeartbeat('invalid-token')

    const count = await db.heartbeats.count()
    expect(count).toBe(0)
  })

  it('非アクティブなモニターには記録されない', async () => {
    const id = await db.monitors.add({ ...baseMonitor, type: 'push', push_token: 'token-abc', active: false })

    await handlePushHeartbeat('token-abc')

    const hb = await db.heartbeats.where('monitor_id').equals(id).first()
    expect(hb).toBeUndefined()
  })
})

describe('checkPushTimeout', () => {
  beforeEach(async () => {
    await db.monitors.clear()
    await db.heartbeats.clear()
  })

  it('タイムアウト超過で heartbeat status=0 が記録される', async () => {
    const id = await addPushMonitor('token-xyz')
    const now = Date.now()
    await db.heartbeats.add({
      monitor_id: id,
      status: 1,
      ping_ms: 0,
      message: 'push received',
      time: now - 700_000, // 700秒前（タイムアウトは600秒）
    })
    const monitor = await db.monitors.get(id)
    const notify = vi.fn()

    await checkPushTimeout(monitor!, DEFAULT_SETTINGS as AppSettings, now, notify)

    const latest = await db.heartbeats.where('monitor_id').equals(id).reverse().limit(1).first()
    expect(latest?.status).toBe(0)
    expect(notify).toHaveBeenCalled()
  })

  it('猶予期内ならDOWNは記録されない', async () => {
    const id = await addPushMonitor('token-xyz')
    const now = Date.now()
    await db.heartbeats.add({
      monitor_id: id,
      status: 1,
      ping_ms: 0,
      message: 'push received',
      time: now - 60_000, // 60秒前（猶予期内）
    })
    const monitor = await db.monitors.get(id)
    const notify = vi.fn()

    await checkPushTimeout(monitor!, DEFAULT_SETTINGS as AppSettings, now, notify)

    const latest = await db.heartbeats.where('monitor_id').equals(id).reverse().limit(1).first()
    expect(latest?.status).toBe(1)
    expect(notify).not.toHaveBeenCalled()
  })

  it('既にDOWN記録済みなら重複して通知しない', async () => {
    const id = await addPushMonitor('token-xyz')
    const now = Date.now()
    await db.heartbeats.add({
      monitor_id: id,
      status: 0,
      ping_ms: 0,
      message: 'push timeout',
      time: now - 700_000,
    })
    const monitor = await db.monitors.get(id)
    const notify = vi.fn()

    await checkPushTimeout(monitor!, DEFAULT_SETTINGS as AppSettings, now, notify)

    expect(notify).not.toHaveBeenCalled()
  })

  it('初回Pushがない状態でもDOWNを記録する', async () => {
    const id = await addPushMonitor('token-xyz')
    const now = Date.now()
    const monitor = await db.monitors.get(id)
    const notify = vi.fn()

    await checkPushTimeout(monitor!, DEFAULT_SETTINGS as AppSettings, now, notify)

    const latest = await db.heartbeats.where('monitor_id').equals(id).reverse().limit(1).first()
    expect(latest?.status).toBe(0)
    expect(notify).toHaveBeenCalled()
  })
})
