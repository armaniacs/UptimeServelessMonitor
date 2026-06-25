import { describe, it, expect } from 'vitest'
import { shouldNotify, isRecovery } from '../../src/background/notification'

describe('isRecovery', () => {
  it('前回DOWN → 今回UP → true', () => {
    expect(isRecovery(0, 1)).toBe(true)
  })
  it('前回UP → 今回DOWN → false', () => {
    expect(isRecovery(1, 0)).toBe(false)
  })
  it('前回UP → 今回UP → false', () => {
    expect(isRecovery(1, 1)).toBe(false)
  })
})

describe('shouldNotify', () => {
  const NOW = 1_000_000_000_000

  it('lastNotifiedAt が null のとき → 通知する', () => {
    expect(shouldNotify(null, 0, NOW)).toBe(true)
  })

  it('再通知間隔0 (毎回) → 常に通知する', () => {
    expect(shouldNotify(NOW - 30_000, 0, NOW)).toBe(true)
  })

  it('再通知間隔30分、経過が20分 → 通知しない', () => {
    expect(shouldNotify(NOW - 20 * 60_000, 30, NOW)).toBe(false)
  })

  it('再通知間隔30分、経過が31分 → 通知する', () => {
    expect(shouldNotify(NOW - 31 * 60_000, 30, NOW)).toBe(true)
  })
})
