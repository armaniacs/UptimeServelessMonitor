import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getSettings } from '@/shared/settings'
import { DEFAULT_SETTINGS, type AppSettings } from '@/shared/types'

describe('getSettings', () => {
  let originalChrome: typeof chrome | undefined

  beforeEach(() => {
    originalChrome = (globalThis as any).chrome
  })

  afterEach(() => {
    ;(globalThis as any).chrome = originalChrome
    vi.restoreAllMocks()
  })

  it('storage に何もない場合は DEFAULT_SETTINGS を返す', async () => {
    ;(globalThis as any).chrome = {
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({})
          }),
        },
      },
    }

    const settings = await getSettings()
    expect(settings).toEqual(DEFAULT_SETTINGS)
  })

  it('ユーザー設定とデフォルトをマージする', async () => {
    const userSettings: Partial<AppSettings> = {
      doh_enabled: false,
      notify_re_alert_minutes: 30,
      retention_mode: 'compact',
    }

    ;(globalThis as any).chrome = {
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({ settings: userSettings })
          }),
        },
      },
    }

    const settings = await getSettings()
    expect(settings.doh_enabled).toBe(false)
    expect(settings.notify_re_alert_minutes).toBe(30)
    expect(settings.retention_mode).toBe('compact')
    expect(settings.doh_provider).toBe(DEFAULT_SETTINGS.doh_provider)
    expect(settings.notify_on_recovery).toBe(DEFAULT_SETTINGS.notify_on_recovery)
  })

  it('USH 設定を含む場合も返す', async () => {
    const ush = { endpoint: 'https://ush.example.com', api_key: 'secret' }

    ;(globalThis as any).chrome = {
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({ settings: { ush } })
          }),
        },
      },
    }

    const settings = await getSettings()
    expect(settings.ush).toEqual(ush)
  })

  it('無効な値があってもデフォルトで上書きしない', async () => {
    const userSettings = { retention_mode: 'invalid' }

    ;(globalThis as any).chrome = {
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({ settings: userSettings })
          }),
        },
      },
    }

    const settings = await getSettings()
    expect(settings.retention_mode).toBe('invalid')
  })
})
