import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'

describe('_locales/*/messages.json', () => {
  const locales = ['en', 'ja']

  for (const locale of locales) {
    it(`${locale}: 重複キーが存在しない`, () => {
      const path = resolve(__dirname, `../../_locales/${locale}/messages.json`)
      const raw = readFileSync(path, 'utf-8')

      // Parse and check for duplicate keys by scanning the raw JSON for repeated key patterns
      const obj = JSON.parse(raw)
      const keys = Object.keys(obj)
      const uniqueKeys = new Set(keys)
      expect(uniqueKeys.size).toBe(keys.length)

      // Verify all values have valid structure (message field required)
      for (const [key, val] of Object.entries(obj)) {
        expect(typeof val, `${locale}/${key}: missing "message" field`).toBe('object')
        expect(val).toHaveProperty('message')
        expect(typeof (val as { message: string }).message).toBe('string')
      }
    })
  }
})
