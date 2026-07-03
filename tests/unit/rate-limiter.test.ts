import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'

let sessionStorage: Record<string, unknown> = {}

function buildChromeMock() {
  sessionStorage = {}
  return {
    storage: {
      session: {
        get: vi.fn((key: string) => Promise.resolve({ [key]: sessionStorage[key] })),
        set: vi.fn((obj: Record<string, unknown>) => {
          Object.assign(sessionStorage, obj)
          return Promise.resolve()
        }),
        remove: vi.fn((key: string) => {
          delete sessionStorage[key]
          return Promise.resolve()
        }),
      },
    },
  }
}

describe('recordAndCheckRateLimit', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    ;(globalThis as any).chrome = buildChromeMock()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('制限内のリクエストは false を返す', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 59; i++) {
      expect(await recordAndCheckRateLimit('key-a')).toBe(false)
    }
  })

  it('上限ちょうどは許容し、超過すると true を返す', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 60; i++) {
      expect(await recordAndCheckRateLimit('key-a')).toBe(false)
    }
    expect(await recordAndCheckRateLimit('key-a')).toBe(true)
  })

  it('ウィンドウ外の古いヒットは削除され、再び許容される', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 60; i++) {
      expect(await recordAndCheckRateLimit('key-a')).toBe(false)
    }
    expect(await recordAndCheckRateLimit('key-a')).toBe(true)

    // 61秒進めると全ヒットが古くなる
    vi.advanceTimersByTime(61_000)

    expect(await recordAndCheckRateLimit('key-a')).toBe(false)
  })

  it('異なるキーは独立にカウントされる', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 60; i++) {
      await recordAndCheckRateLimit('key-a')
    }
    expect(await recordAndCheckRateLimit('key-a')).toBe(true)

    // key-b は別カウント
    expect(await recordAndCheckRateLimit('key-b')).toBe(false)
  })

  it('グローバルレート制限がトークン回転を防ぐ', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    // 多くの異なるトークンを少量ずつ使用しても、グローバル制限に到達する
    for (let i = 0; i < 10_000; i++) {
      await recordAndCheckRateLimit(`rotated-${i}`)
    }

    const result = await recordAndCheckRateLimit('rotated-next')
    console.log('[TEST DEBUG] final result:', result)
    expect(result).toBe(true)
  })

  it('session storage から既存のヒットを復元する', async () => {
    // リミット直前の状態を session storage に入れておく
    const now = Date.now()
    sessionStorage['rl_key-a'] = Array.from({ length: 59 }, (_, i) => now - i * 100)

    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    expect(await recordAndCheckRateLimit('key-a')).toBe(false)
    expect(await recordAndCheckRateLimit('key-a')).toBe(true)
  })

  it('storage.get が reject されても制限判定は動作する', async () => {
    ;(globalThis as any).chrome = {
      storage: {
        session: {
          get: vi.fn(() => Promise.reject(new Error('storage error'))),
          set: vi.fn(() => Promise.resolve()),
          remove: vi.fn(() => Promise.resolve()),
        },
      },
    }

    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    expect(await recordAndCheckRateLimit('key-a')).toBe(false)
  })

  it('同時アクセスでヒットが損失しない（TOCTOU耐性）', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    // Fire 4 concurrent calls for the same unknown key.
    // The TOCTOU bug would cause both to see an empty cache and create
    // separate arrays, losing one hit. This test verifies all 4 hits stick.
    const results = await Promise.all([
      recordAndCheckRateLimit('toctou-key'),
      recordAndCheckRateLimit('toctou-key'),
      recordAndCheckRateLimit('toctou-key'),
      recordAndCheckRateLimit('toctou-key'),
    ])
    expect(results.every(r => r === false)).toBe(true)

    // Exhaust remaining capacity: 4 + 56 = 60
    for (let i = 0; i < 56; i++) {
      await recordAndCheckRateLimit('toctou-key')
    }
    expect(await recordAndCheckRateLimit('toctou-key')).toBe(true)
  })

  it('キー数の上限を超えると最古のキーが削除される', async () => {
    const { recordAndCheckRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 1_001; i++) {
      await recordAndCheckRateLimit(`key-${i}`)
    }

    // key-0 は最古なので削除されている
    expect(await recordAndCheckRateLimit('key-0')).toBe(false)
    // key-1000 は最新なので残っている（既に1回ヒットしているため2回目は false）
    expect(await recordAndCheckRateLimit('key-1000')).toBe(false)
  })
})

describe('resetRateLimit', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers()
    ;(globalThis as any).chrome = buildChromeMock()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('指定キーの制限状態をクリアする', async () => {
    const { recordAndCheckRateLimit, resetRateLimit } = await import('@/background/rate-limiter')

    for (let i = 0; i < 60; i++) {
      await recordAndCheckRateLimit('key-a')
    }
    expect(await recordAndCheckRateLimit('key-a')).toBe(true)

    await resetRateLimit('key-a')

    expect(chrome.storage.session.remove).toHaveBeenCalledWith('rl_key-a')
    expect(await recordAndCheckRateLimit('key-a')).toBe(false)
  })
})
