import { describe, it, expect } from 'vitest'
import { buildExportJson } from '@/shared/export'
import type { Monitor, UshConfig } from '@/shared/types'

const monitors: Monitor[] = [
  { id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true },
  { id: 2, name: 'DNS', type: 'dns', url: 'api.example.com', hash_mode: 'fqdn', interval_sec: 60, active: true },
]

const monitorsWithPush: Monitor[] = [
  ...monitors,
  { id: 3, name: 'PushJob', type: 'push', url: '', hash_mode: 'path', interval_sec: 300, active: true, push_token: 'uuid-push-token-abc' },
]

const ush: UshConfig = { endpoint: 'https://ush.example.com', api_key: 'key123' }

describe('buildExportJson', () => {
  it('schema="1"が含まれる', () => {
    const json = buildExportJson(monitors)
    expect(json.schema).toBe('1')
  })

  it('monitors配列に全件含まれる', () => {
    const json = buildExportJson(monitors)
    expect(json.monitors).toHaveLength(2)
  })

  it('USH設定ありの場合ushキーが含まれる（api_keyは除外）', () => {
    const json = buildExportJson(monitors, ush)
    expect(json.ush).toEqual({ endpoint: 'https://ush.example.com' })
  })

  it('USH設定なしの場合ushキーが省略される', () => {
    const json = buildExportJson(monitors)
    expect(json.ush).toBeUndefined()
  })

  it('tags を含むモニターもエクスポートされる', () => {
    const tagged: Monitor[] = [
      { id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['production', 'api'] },
    ]
    const json = buildExportJson(tagged)
    expect(json.monitors[0].tags).toEqual(['production', 'api'])
  })

  it('push_token がエクスポートに含まれない（セキュリティ保護）', () => {
    const json = buildExportJson(monitorsWithPush)
    expect(json.monitors[2]).not.toHaveProperty('push_token')
  })

  it('api_key がエクスポートに含まれない（セキュリティ保護）', () => {
    const json = buildExportJson(monitors, ush)
    expect(json.ush).not.toHaveProperty('api_key')
    expect(json.ush).toEqual({ endpoint: 'https://ush.example.com' })
  })
})
