import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkKeyword, checkJsonQuery, resolvePath } from '../../src/background/monitor'

beforeEach(() => {
  vi.restoreAllMocks()
})

function mockFetch(body: string, status = 200) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    status,
    text: () => Promise.resolve(body),
    json: () => Promise.resolve(JSON.parse(body)),
  }))
}

function mockFetchFail(err: Error) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(err))
}

// resolvePath
describe('resolvePath', () => {
  it('$.status → obj.status', () => {
    expect(resolvePath({ status: 'ok' }, '$.status')).toBe('ok')
  })
  it('$.a.b.c → ネスト値', () => {
    expect(resolvePath({ a: { b: { c: 42 } } }, '$.a.b.c')).toBe(42)
  })
  it('存在しないパス → undefined', () => {
    expect(resolvePath({ x: 1 }, '$.y.z')).toBeUndefined()
  })
  it('空パス $.  → obj そのもの', () => {
    const obj = { v: 1 }
    expect(resolvePath(obj, '$.')).toBe(obj)
  })
  it('$ のみ → obj そのもの', () => {
    const obj = { v: 1 }
    expect(resolvePath(obj, '$')).toBe(obj)
  })
})

// checkKeyword
describe('checkKeyword', () => {
  it('キーワードあり (absent=false) → status=1', async () => {
    mockFetch('<html>Welcome to our site</html>')
    const r = await checkKeyword('https://x.com', 'Welcome', false, 5000)
    expect(r.status).toBe(1)
    expect(r.message).toContain('keyword found')
  })

  it('キーワードなし (absent=false) → status=0', async () => {
    mockFetch('<html>Hello World</html>')
    const r = await checkKeyword('https://x.com', 'Welcome', false, 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('keyword not found')
  })

  it('キーワードなし (absent=true) → status=1 (反転)', async () => {
    mockFetch('<html>Normal page</html>')
    const r = await checkKeyword('https://x.com', 'Under Maintenance', true, 5000)
    expect(r.status).toBe(1)
    expect(r.message).toContain('keyword absent (ok)')
  })

  it('キーワードあり (absent=true) → status=0 (反転)', async () => {
    mockFetch('<html>Under Maintenance</html>')
    const r = await checkKeyword('https://x.com', 'Under Maintenance', true, 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('keyword found (unexpected)')
  })

  it('ボディ空 → status=0 body unreadable', async () => {
    mockFetch('')
    const r = await checkKeyword('https://x.com', 'Welcome', false, 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('body unreadable')
  })

  it('fetch失敗 → status=0', async () => {
    mockFetchFail(new Error('Network error'))
    const r = await checkKeyword('https://x.com', 'Welcome', false, 5000)
    expect(r.status).toBe(0)
  })
})

// checkJsonQuery
describe('checkJsonQuery', () => {
  it('パスの値が期待値と一致 → status=1', async () => {
    mockFetch('{"status":"ok"}')
    const r = await checkJsonQuery('https://api.com', '$.status', 'ok', 5000)
    expect(r.status).toBe(1)
  })

  it('パスの値が期待値と不一致 → status=0 (実際の値をメッセージに含む)', async () => {
    mockFetch('{"status":"error"}')
    const r = await checkJsonQuery('https://api.com', '$.status', 'ok', 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('error')
  })

  it('パスが存在しない → status=0 path not found', async () => {
    mockFetch('{"result":"ok"}')
    const r = await checkJsonQuery('https://api.com', '$.data.id', 'anything', 5000)
    expect(r.status).toBe(0)
    expect(r.message).toContain('path not found')
  })

  it('レスポンスがJSONでない → status=0', async () => {
    mockFetch('<html>Not JSON</html>')
    const r = await checkJsonQuery('https://api.com', '$.status', 'ok', 5000)
    expect(r.status).toBe(0)
  })

  it('fetch失敗 → status=0', async () => {
    mockFetchFail(new Error('timeout'))
    const r = await checkJsonQuery('https://api.com', '$.status', 'ok', 5000)
    expect(r.status).toBe(0)
  })
})
