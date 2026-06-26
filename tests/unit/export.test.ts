import { describe, it, expect } from 'vitest'
import { buildExportJson } from '@/shared/export'
import type { Monitor, UshConfig } from '@/shared/types'

const monitors: Monitor[] = [
  { id: 1, name: 'API', type: 'http', url: 'https://api.example.com', hash_mode: 'path', interval_sec: 60, active: true },
  { id: 2, name: 'DNS', type: 'dns', url: 'api.example.com', hash_mode: 'fqdn', interval_sec: 60, active: true },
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

  it('USH設定ありの場合ushキーが含まれる', () => {
    const json = buildExportJson(monitors, ush)
    expect(json.ush).toEqual(ush)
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
})
