import { describe, it, expect } from 'vitest'
import { hashUrl } from '@/shared/hash'

describe('hashUrl', () => {
  it('pathモード: 64文字の16進文字列を返す', async () => {
    const hash = await hashUrl('https://example.com/api/v1', 'path')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('fqdnモード: FQDNのみをハッシュする', async () => {
    const hash = await hashUrl('https://example.com/api/v1', 'fqdn')
    const expected = await hashUrl('example.com', 'path')
    expect(hash).toBe(expected)
  })

  it('domainモード: 登録ドメインのみをハッシュする', async () => {
    const hash = await hashUrl('https://sub.example.com/path', 'domain')
    const expected = await hashUrl('example.com', 'path')
    expect(hash).toBe(expected)
  })

  it('同じ入力は常に同じハッシュを返す', async () => {
    const h1 = await hashUrl('https://example.com', 'path')
    const h2 = await hashUrl('https://example.com', 'path')
    expect(h1).toBe(h2)
  })
})
