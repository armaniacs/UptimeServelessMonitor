import { describe, it, expect } from 'vitest'
import { parseImportJson } from '@/shared/import'

describe('parseImportJson', () => {
  it('正常な usm-config.json をパースしてモニター配列を返す', () => {
    const json = JSON.stringify({
      schema: '1',
      monitors: [{ name: 'Test', type: 'http', url: 'https://example.com', hash_mode: 'path', interval_sec: 60, active: true }],
    })
    const result = parseImportJson(json)
    expect(result.monitors).toHaveLength(1)
    expect(result.monitors[0].name).toBe('Test')
  })

  it('USH設定を含む場合も返す', () => {
    const json = JSON.stringify({
      schema: '1',
      ush: { endpoint: 'https://ush.example.com', api_key: 'abc' },
      monitors: [],
    })
    const result = parseImportJson(json)
    expect(result.ush?.api_key).toBe('abc')
  })

  it('monitors フィールドがない場合はエラー', () => {
    expect(() => parseImportJson(JSON.stringify({ schema: '1' }))).toThrow()
  })

  it('schema フィールドがない場合はエラー', () => {
    expect(() => parseImportJson(JSON.stringify({ monitors: [] }))).toThrow()
  })

  it('不正な JSON 文字列はエラー', () => {
    expect(() => parseImportJson('not json')).toThrow()
  })

  it('monitors が配列でない場合はエラー', () => {
    expect(() => parseImportJson(JSON.stringify({ schema: '1', monitors: 'bad' }))).toThrow()
  })

  it('インポート時に monitor.id は除外される', () => {
    const json = JSON.stringify({
      schema: '1',
      monitors: [{ id: 99, name: 'T', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true }],
    })
    const result = parseImportJson(json)
    expect('id' in result.monitors[0]).toBe(false)
  })

  it('tags を含むモニターもインポート時に保持される', () => {
    const json = JSON.stringify({
      schema: '1',
      monitors: [{ id: 99, name: 'T', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true, tags: ['production', 'api'] }],
    })
    const result = parseImportJson(json)
    expect(result.monitors[0].tags).toEqual(['production', 'api'])
    expect('id' in result.monitors[0]).toBe(false)
  })

  it('レガシーな tcp タイプを http-port に変換する', () => {
    const json = JSON.stringify({
      schema: '1',
      monitors: [{ id: 99, name: 'Legacy', type: 'tcp', url: 'example.com:8080', hash_mode: 'path', interval_sec: 60, active: true }],
    })
    const result = parseImportJson(json)
    expect(result.monitors[0].type).toBe('http-port')
    expect('id' in result.monitors[0]).toBe(false)
  })

  it('schema バージョンが "1" 以外の場合はエラー', () => {
    const json = JSON.stringify({
      schema: '2',
      monitors: [{ name: 'Legacy', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true }],
    })
    expect(() => parseImportJson(json)).toThrow('未対応の schema バージョンです: 2')
  })
})
