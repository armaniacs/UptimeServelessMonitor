import { readFileSync } from 'fs'
import { resolve } from 'path'

// Load i18n messages for test environment
const jaMessages = JSON.parse(
  readFileSync(resolve('_locales/ja/messages.json'), 'utf-8')
)

export function createChromeMock(overrides: Record<string, any> = {}): any {
  return {
    i18n: {
      getMessage: (key: string, substitutions?: string | string[]): string => {
        const msg = jaMessages[key]?.message
        if (!msg) return key
        if (!substitutions) return msg
        const subs = Array.isArray(substitutions) ? substitutions : [substitutions]
        return subs.reduce((result, sub, i) => result.replace(`$${i + 1}`, sub), msg)
      },
    },
    ...overrides,
  }
}
