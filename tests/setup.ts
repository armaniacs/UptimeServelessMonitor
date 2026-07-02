import 'fake-indexeddb/auto'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// Load i18n messages for test environment
const jaMessages = JSON.parse(
  readFileSync(resolve('_locales/ja/messages.json'), 'utf-8')
)

// Mock chrome.i18n for tests
if (!globalThis.chrome) {
  globalThis.chrome = {} as any
}
if (!globalThis.chrome.i18n) {
  globalThis.chrome.i18n = {
    getMessage: (key: string, substitutions?: string | string[]): string => {
      const msg = jaMessages[key]?.message
      if (!msg) return key
      if (!substitutions) return msg
      const subs = Array.isArray(substitutions) ? substitutions : [substitutions]
      return subs.reduce((result, sub, i) => result.replace(`$${i + 1}`, sub), msg)
    },
  }
}

// Patch global fetch so wasm files are served from local filesystem in jsdom/Node test env.
// The @subframe7536/sqlite-wasm package uses fetch() to load wa-sqlite.wasm.
const _originalFetch = globalThis.fetch
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = input instanceof URL ? input.href : String(input)
  if (url.endsWith('.wasm') || url.includes('wa-sqlite')) {
    const filePath = url.startsWith('file://')
      ? url.slice('file://'.length)
      : resolve('node_modules/@subframe7536/sqlite-wasm/dist', url.split('/').at(-1)!)
    const buffer = readFileSync(filePath)
    return new Response(buffer, {
      status: 200,
      headers: { 'Content-Type': 'application/wasm' },
    })
  }
  return _originalFetch(input, init)
}
