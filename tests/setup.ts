import 'fake-indexeddb/auto'
import { readFileSync } from 'fs'
import { resolve } from 'path'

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
