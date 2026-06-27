import { DEFAULT_SETTINGS, type AppSettings } from './types'

export function getSettings(): Promise<AppSettings> {
  return new Promise(resolve => {
    chrome.storage.local.get('settings', result => {
      resolve({ ...DEFAULT_SETTINGS, ...(result['settings'] ?? {}) })
    })
  })
}
