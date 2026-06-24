import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { checkWithRetry } from '@/background/retry'

describe('checkWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('1回目で成功した場合、status=1を返す', async () => {
    const checker = vi.fn().mockResolvedValue({ status: 1, ping_ms: 100, message: '200' })
    const result = await checkWithRetry(checker, 3, 5_000)
    expect(result.status).toBe(1)
    expect(checker).toHaveBeenCalledTimes(1)
  })

  it('1回失敗後に成功した場合、status=1を返す', async () => {
    const checker = vi.fn()
      .mockResolvedValueOnce({ status: 0, ping_ms: 100, message: 'err' })
      .mockResolvedValueOnce({ status: 1, ping_ms: 100, message: '200' })

    const promise = checkWithRetry(checker, 3, 5_000)
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.status).toBe(1)
    expect(checker).toHaveBeenCalledTimes(2)
  })

  it('3回連続失敗でstatus=0(DOWN確定)を返す', async () => {
    const checker = vi.fn().mockResolvedValue({ status: 0, ping_ms: 100, message: 'timeout' })

    const promise = checkWithRetry(checker, 3, 5_000)
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.status).toBe(0)
    expect(checker).toHaveBeenCalledTimes(3)
  })
})
