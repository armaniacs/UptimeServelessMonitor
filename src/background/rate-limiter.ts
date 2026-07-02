/**
 * Sliding-window rate limiter backed by chrome.storage.session.
 *
 * The in-memory cache survives SW restarts by hydrating from session storage
 * on first access. State is intentionally transient: it is cleared when the
 * browser session ends. Persistence is best-effort — if the SW terminates
 * before the async write completes, recent hits may be lost after restart.
 * This is acceptable because the rate limiter is an abuse-prevention aid,
 * not a cryptographic security boundary.
 */

const WINDOW_MS = 60_000
const MAX_HITS_PER_KEY = 60
const MAX_HITS_GLOBAL = 10_000
const STORAGE_PREFIX = 'rl_'
const MAX_KEYS = 1_000
const GLOBAL_KEY = '__global__'

const windows = new Map<string, number[]>()

let flushTimer: ReturnType<typeof setTimeout> | null = null
const dirtyKeys = new Set<string>()

function setWindow(key: string, hits: number[]): void {
  if (key !== GLOBAL_KEY && !windows.has(key) && windows.size >= MAX_KEYS) {
    // Evict the oldest non-global key (FIFO) to bound memory growth under token
    // floods. The global counter is never evicted so the cross-token limit
    // remains accurate.
    const evictKey = Array.from(windows.keys()).find(k => k !== GLOBAL_KEY)
    if (evictKey !== undefined) {
      windows.delete(evictKey)
    }
  }
  windows.set(key, hits)
}

async function flushToStorage(): Promise<void> {
  flushTimer = null
  const entries: Record<string, number[]> = {}
  for (const key of dirtyKeys) {
    const hits = windows.get(key)
    if (hits) {
      entries[STORAGE_PREFIX + key] = hits
    }
  }
  dirtyKeys.clear()
  if (Object.keys(entries).length === 0) return
  try {
    await chrome.storage.session.set(entries)
  } catch {
    // Ignore write failures; the in-memory window is still authoritative.
  }
}

function markDirty(key: string): void {
  dirtyKeys.add(key)
  if (flushTimer == null) {
    flushTimer = setTimeout(() => void flushToStorage(), 5_000)
  }
}

/**
 * Records a hit for the key and returns true when the configured request
 * limit has been exceeded within the sliding time window. Otherwise returns
 * false.
 *
 * Also enforces a global limit across all keys to prevent abuse by rotating
 * tokens or origins.
 */
export async function recordAndCheckRateLimit(key: string): Promise<boolean> {
  const now = Date.now()

  // Global limit: count all hits regardless of token.
  const globalLimited = await isKeyLimited(GLOBAL_KEY, now)
  if (globalLimited) {
    console.log('[USM DEBUG] global rate limited', key, windows.get(GLOBAL_KEY)?.length)
    return true
  }

  return isKeyLimited(key, now)
}

async function isKeyLimited(key: string, now: number): Promise<boolean> {
  let hits = windows.get(key)

  if (!hits) {
    let stored: number[] | undefined
    try {
      const data = await chrome.storage.session.get(STORAGE_PREFIX + key)
      stored = data[STORAGE_PREFIX + key] as number[] | undefined
    } catch {
      stored = undefined
    }

    // Another concurrent call may have populated the cache while we awaited.
    hits = windows.get(key)
    if (!hits) {
      hits = stored ?? []
      setWindow(key, hits)
    }
  }

  const limit = key === GLOBAL_KEY ? MAX_HITS_GLOBAL : MAX_HITS_PER_KEY
  const recent = hits.filter(ts => now - ts < WINDOW_MS)
  if (recent.length >= limit) {
    // Keep the trimmed window even on rate-limited requests so memory does not
    // grow under sustained attack.
    setWindow(key, recent)
    markDirty(key)
    return true
  }

  recent.push(now)
  setWindow(key, recent)
  markDirty(key)

  return false
}

/**
 * Clears the rate-limit state for a key. Intended for tests and future admin
 * reset APIs.
 */
export async function resetRateLimit(key: string): Promise<void> {
  windows.delete(key)
  dirtyKeys.delete(key)
  await chrome.storage.session.remove(STORAGE_PREFIX + key)
}
