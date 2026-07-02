import { describe, it, expect } from 'vitest'
import { timingSafeEqual } from '@/shared/timing-safe'

describe('timingSafeEqual', () => {
  it('同一文字列は true を返す', () => {
    expect(timingSafeEqual('same-string', 'same-string')).toBe(true)
  })

  it('長さが異なる文字列は false を返す', () => {
    expect(timingSafeEqual('short', 'longer-string')).toBe(false)
  })

  it('長さは同じだが内容が異なる文字列は false を返す', () => {
    expect(timingSafeEqual('token-abc', 'token-xyz')).toBe(false)
  })

  it('空文字列同士は true を返す', () => {
    expect(timingSafeEqual('', '')).toBe(true)
  })

  it('片方が空文字列なら false を返す', () => {
    expect(timingSafeEqual('', 'non-empty')).toBe(false)
  })

  it('Unicode 文字列も正しく比較する', () => {
    expect(timingSafeEqual('日本語-token', '日本語-token')).toBe(true)
    expect(timingSafeEqual('日本語-token', '英語-token')).toBe(false)
  })
})
