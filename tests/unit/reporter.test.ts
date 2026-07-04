import { describe, it, expect, vi, beforeEach } from 'vitest'
import { sendReport } from '@/background/reporter'
import type { Heartbeat, Monitor, UshConfig } from '@/shared/types'

const monitor: Monitor = {
  id: 1,
  name: 'Test',
  type: 'http',
  url: 'https://example.com',
  hash_mode: 'path',
  interval_sec: 60,
  active: true,
}

const heartbeat: Heartbeat = {
  monitor_id: 1,
  status: 1,
  ping_ms: 100,
  message: '200',
  time: 1718912345000,
}

const ushConfig: UshConfig = {
  endpoint: 'https://test.ush.example.com',
  api_key: 'test-api-key',
}

describe('sendReport', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ accepted: 1, rejected: 0 }), { status: 200 })
      )
    )
  })

  it('正しいエンドポイントにPOSTする', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      'https://test.ush.example.com/v1/report',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('Bearerトークンを送信する', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit
    expect((opts.headers as Record<string, string>)['Authorization']).toBe('Bearer test-api-key')
  })

  it('URLの平文を送信せずハッシュを送信する', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit
    const body = JSON.parse(opts.body as string)
    expect(body.monitors[0].url_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(body)).not.toContain('example.com')
  })

  it('fetch失敗でもエラーをthrowしない', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    await expect(sendReport(ushConfig, monitor, heartbeat, 'usm')).resolves.not.toThrow()
  })

  it('HTTPエラーレスポンス(500)をチェックしていない（既知の課題）', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('Internal Server Error', { status: 500 })
    )
    // 現状の実装は response.ok をチェックせず、catch もしないので
    // HTTP エラーをサイレントに無視する
    await expect(sendReport(ushConfig, monitor, heartbeat, 'usm')).resolves.not.toThrow()
  })
})
