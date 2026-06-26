import { describe, it, expect } from 'vitest'
import { filterByTag, collectAllTags } from '@/shared/tag-filter'
import type { Monitor } from '@/shared/types'

const base = { name: '', type: 'http' as const, url: '', hash_mode: 'path' as const, interval_sec: 60, active: true }

const monitors: Monitor[] = [
  { ...base, id: 1, tags: ['production', 'api'] },
  { ...base, id: 2, tags: ['production'] },
  { ...base, id: 3, tags: ['staging'] },
  { ...base, id: 4 },
]

describe('filterByTag', () => {
  it('tag=null で全件返す', () => {
    expect(filterByTag(monitors, null)).toHaveLength(4)
  })

  it('"production" で2件', () => {
    expect(filterByTag(monitors, 'production')).toHaveLength(2)
  })

  it('"staging" で1件', () => {
    expect(filterByTag(monitors, 'staging')).toHaveLength(1)
  })

  it('存在しないタグで0件', () => {
    expect(filterByTag(monitors, 'unknown')).toHaveLength(0)
  })

  it('空文字列タグはフィルタ対象として扱う', () => {
    expect(filterByTag(monitors, '')).toHaveLength(0)
  })

  it('空配列でも tag=null で空配列を返す', () => {
    expect(filterByTag([], null)).toHaveLength(0)
  })
})

describe('collectAllTags', () => {
  it('全タグを重複なくソート済みで返す', () => {
    expect(collectAllTags(monitors)).toEqual(['api', 'production', 'staging'])
  })

  it('タグがないモニターだけの場合は空配列', () => {
    expect(collectAllTags([{ ...base, id: 5 }])).toEqual([])
  })
})
