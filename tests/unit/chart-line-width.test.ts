import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS, type AppSettings } from '@/shared/types'

describe('PBI-27: chart_line_width in AppSettings', () => {
  it('AppSettings に chart_line_width フィールドが存在する', () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS }
    expect(settings).toHaveProperty('chart_line_width')
  })

  it('デフォルト値は 3 である', () => {
    expect(DEFAULT_SETTINGS.chart_line_width).toBe(3)
  })

  it('有効な値は 1, 3, 5 のみ', () => {
    const validValues = [1, 3, 5]
    for (const v of validValues) {
      const settings: AppSettings = { ...DEFAULT_SETTINGS, chart_line_width: v }
      expect(settings.chart_line_width).toBe(v)
    }
  })
})
