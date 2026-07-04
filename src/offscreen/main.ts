/**
 * Offscreen Document entry point.
 * Receives DbRequest messages from SW via chrome.runtime.sendMessage,
 * forwards them to the Dedicated Worker, and replies via sendResponse.
 */

import type { OffscreenMessage, OffscreenResponse } from './protocol'

let worker: Worker | null = null

try {
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
} catch (err) {
  console.error('[USM offscreen] failed to create worker', err)
}

const pending = new Map<string, (response: unknown) => void>()

if (worker) {
  worker.onmessage = (event: MessageEvent<OffscreenResponse>) => {
    const { requestId, response } = event.data
    const resolve = pending.get(requestId)
    if (resolve) {
      pending.delete(requestId)
      resolve(response)
    }
  }

  worker.onerror = (err) => {
    console.error('[USM offscreen] worker error', err)
  }
}

// Always register the message listener so SW can connect,
// even if Worker failed to create.
chrome.runtime.onMessage.addListener((msg: OffscreenMessage, sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false
  if (sender.id !== chrome.runtime.id) return false

  const { requestId, request } = msg

  if (!worker) {
    sendResponse({ ok: false, error: 'Worker not available' } as OffscreenResponse['response'])
    return false
  }

  const promise = new Promise(resolve => {
    pending.set(requestId, resolve)
  })

  worker.postMessage({ requestId, request })

  promise.then(sendResponse)

  return true // keep message channel open for async response
})

// Notify the SW that the offscreen message relay is ready.
chrome.runtime.connect({ name: 'offscreen-ready' })
