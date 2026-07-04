import { describe, it, expect } from 'vitest'
import type { DbRequest, DbResponse, OffscreenMessage, OffscreenResponse } from '@/offscreen/protocol'

describe('offscreen message protocol types', () => {
  it('DbRequest variants are type-safe', () => {
    const req1: DbRequest = { type: 'monitors.getAll' }
    const req2: DbRequest = { type: 'heartbeats.add', payload: { monitor_id: 1, status: 1, ping_ms: 50, message: 'ok', time: 1000 } }
    const req3: DbRequest = { type: 'heartbeats.query', monitor_id: 1, since: 0 }
    const req4: DbRequest = { type: 'heartbeats.prune', now: Date.now() }
    const req5: DbRequest = { type: 'db.ping' }
    expect([req1, req2, req3, req4, req5].map(r => r.type)).toEqual([
      'monitors.getAll',
      'heartbeats.add',
      'heartbeats.query',
      'heartbeats.prune',
      'db.ping',
    ])
  })

  it('DbResponse ok variant carries data', () => {
    const ok: DbResponse<string[]> = { ok: true, data: ['a', 'b'] }
    expect(ok.ok).toBe(true)
    if (ok.ok) expect(ok.data).toEqual(['a', 'b'])
  })

  it('DbResponse error variant carries error message', () => {
    const err: DbResponse<never> = { ok: false, error: 'something went wrong' }
    expect(err.ok).toBe(false)
    if (!err.ok) expect(err.error).toBe('something went wrong')
  })

  it('OffscreenMessage has target=offscreen and requestId', () => {
    const msg: OffscreenMessage = {
      target: 'offscreen',
      requestId: 'test-123',
      request: { type: 'db.ping' },
    }
    expect(msg.target).toBe('offscreen')
    expect(msg.requestId).toBe('test-123')
  })

  it('OffscreenResponse pairs requestId with response', () => {
    const res: OffscreenResponse = {
      requestId: 'test-123',
      response: { ok: true, data: 'pong' },
    }
    expect(res.requestId).toBe('test-123')
    expect(res.response.ok).toBe(true)
  })
})
