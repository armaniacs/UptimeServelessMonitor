# USM Chrome Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** USM (Uptime Serverless Monitor) — Manifest V3 Chrome拡張機能として、ブラウザのService Workerを監視エンジンにしたWebサービス死活監視ツールをTypeScriptで実装する。

**Architecture:** background Service Worker が chrome.alarms で1分ごとに起動し、IndexedDB (Dexie.js) から監視設定を読み込んでfetch/DoHで監視を実行する。ダッシュボードはVue 3 + Tailwind CSSの専用タブで表示し、IndexedDBの変更をリアクティブに反映する。

**Tech Stack:** TypeScript, Vite (bundler), Chrome Manifest V3, Dexie.js (IndexedDB), Vue 3, Tailwind CSS v4, Chart.js, Vitest (unit tests)

---

## ファイル構造

```
uptime-serverless-monitor/
├── manifest.json
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.ts          # Tailwind v4 config
├── src/
│   ├── background/
│   │   ├── index.ts            # Service Worker エントリーポイント
│   │   ├── monitor.ts          # HTTP/DNS監視ロジック
│   │   ├── retry.ts            # リトライ・DOWN判定ロジック
│   │   └── reporter.ts         # USHへのレポート送信
│   ├── db/
│   │   ├── index.ts            # Dexie インスタンス export
│   │   ├── schema.ts           # monitors / heartbeats テーブル定義
│   │   └── cleanup.ts          # 90日/100,000件の自動削除
│   ├── dashboard/
│   │   ├── index.html
│   │   ├── main.ts             # Vue app エントリーポイント
│   │   ├── App.vue             # ルートコンポーネント
│   │   ├── components/
│   │   │   ├── MonitorList.vue        # 監視一覧
│   │   │   ├── MonitorCard.vue        # 1監視のサマリカード
│   │   │   ├── HeartbeatBar.vue       # 過去90日ブロック表示
│   │   │   ├── ResponseTimeChart.vue  # 折れ線グラフ (Chart.js)
│   │   │   ├── AddMonitorModal.vue    # 監視追加モーダル
│   │   │   └── SettingsPanel.vue      # 設定パネル (USH連携・エクスポート)
│   │   └── composables/
│   │       ├── useMonitors.ts         # monitors CRUD
│   │       └── useHeartbeats.ts       # heartbeats クエリ
│   └── shared/
│       ├── types.ts            # Monitor / Heartbeat 型定義
│       └── hash.ts             # SHA-256 URLハッシュユーティリティ
├── tests/
│   ├── unit/
│   │   ├── monitor.test.ts
│   │   ├── retry.test.ts
│   │   ├── reporter.test.ts
│   │   ├── cleanup.test.ts
│   │   └── hash.test.ts
│   └── setup.ts
└── dist/                       # ビルド成果物 (gitignore)
```

---

## Task 1: プロジェクト初期化とビルド環境構築

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `.gitignore`

- [ ] **Step 1: package.json を作成する**

```json
{
  "name": "uptime-serverless-monitor",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "vite build --watch",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "@crxjs/vite-plugin": "^2.0.0-beta.27",
    "@types/chrome": "^0.0.268",
    "typescript": "^5.4.0",
    "vite": "^5.4.0",
    "vitest": "^2.0.0",
    "jsdom": "^24.0.0",
    "@vitest/coverage-v8": "^2.0.0"
  },
  "dependencies": {
    "vue": "^3.4.0",
    "dexie": "^3.2.7",
    "chart.js": "^4.4.0"
  }
}
```

- [ ] **Step 2: npm install を実行する**

```bash
cd /Users/yaar/Playground/UptimeServelessMonitor
npm install
```

Expected: node_modules が作成され、package-lock.json が生成される。

- [ ] **Step 3: tsconfig.json を作成する**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "jsx": "preserve",
    "lib": ["ES2022", "DOM"],
    "types": ["chrome"],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["src/**/*", "tests/**/*", "vite.config.ts"]
}
```

- [ ] **Step 4: vite.config.ts を作成する**

```typescript
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import vue from '@vitejs/plugin-vue'
import manifest from './manifest.json'
import path from 'path'

export default defineConfig({
  plugins: [
    vue(),
    crx({ manifest }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
})
```

- [ ] **Step 5: @vitejs/plugin-vue を追加する**

```bash
npm install -D @vitejs/plugin-vue
```

- [ ] **Step 6: .gitignore を作成する**

```
node_modules/
dist/
*.local
.DS_Store
```

- [ ] **Step 7: コミットする**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts .gitignore
git commit -m "chore: initialize TypeScript + Vite project"
```

---

## Task 2: manifest.json と共有型定義

**Files:**
- Create: `manifest.json`
- Create: `src/shared/types.ts`

- [ ] **Step 1: manifest.json を作成する**

```json
{
  "manifest_version": 3,
  "name": "Uptime Serverless Monitor",
  "version": "0.1.0",
  "description": "Browser-based uptime monitoring using Service Worker",
  "permissions": [
    "alarms",
    "notifications",
    "storage",
    "identity"
  ],
  "host_permissions": ["<all_urls>"],
  "background": {
    "service_worker": "src/background/index.ts",
    "type": "module"
  },
  "action": {
    "default_title": "Uptime Serverless Monitor"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'"
  }
}
```

- [ ] **Step 2: src/shared/types.ts を作成する**

```typescript
export type MonitorType = 'http' | 'dns'
export type HashMode = 'path' | 'fqdn' | 'domain'

export interface Monitor {
  id?: number
  name: string
  type: MonitorType
  url: string
  hash_mode: HashMode
  interval_sec: number
  active: boolean
}

export interface Heartbeat {
  id?: number
  monitor_id: number
  status: 0 | 1
  ping_ms: number
  message: string
  time: number
}

export interface UshConfig {
  endpoint: string
  api_key: string
}

export interface AppSettings {
  ush?: UshConfig
  doh_provider: string
  doh_enabled: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  doh_provider: 'https://cloudflare-dns.com/dns-query',
  doh_enabled: true,
}
```

- [ ] **Step 3: アイコンのプレースホルダーを作成する**

```bash
mkdir -p /Users/yaar/Playground/UptimeServelessMonitor/icons
# 仮アイコン（実際の画像は後で差し替える）
# 16x16, 48x48, 128x128 の PNG が必要
# ここでは空ファイルを作成してビルドエラーを防ぐ
touch icons/icon16.png icons/icon48.png icons/icon128.png
```

- [ ] **Step 4: コミットする**

```bash
git add manifest.json src/shared/types.ts icons/
git commit -m "feat: add manifest.json and shared type definitions"
```

---

## Task 3: IndexedDB スキーマ (Dexie.js)

**Files:**
- Create: `src/db/schema.ts`
- Create: `src/db/index.ts`
- Create: `src/db/cleanup.ts`
- Create: `tests/unit/cleanup.test.ts`
- Create: `tests/setup.ts`

- [ ] **Step 1: tests/setup.ts を作成する**

```typescript
// fake-indexeddb を使ってブラウザ外でDexieをテストできるようにする
import 'fake-indexeddb/auto'
```

- [ ] **Step 2: fake-indexeddb をインストールする**

```bash
npm install -D fake-indexeddb
```

- [ ] **Step 3: src/db/schema.ts を作成する**

```typescript
import Dexie, { type EntityTable } from 'dexie'
import type { Monitor, Heartbeat } from '@/shared/types'

export class UsmDatabase extends Dexie {
  monitors!: EntityTable<Monitor, 'id'>
  heartbeats!: EntityTable<Heartbeat, 'id'>

  constructor() {
    super('UptimeServerlessMonitor')
    this.version(1).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
    })
  }
}
```

- [ ] **Step 4: src/db/index.ts を作成する**

```typescript
import { UsmDatabase } from './schema'

export const db = new UsmDatabase()
```

- [ ] **Step 5: cleanup の failing test を書く**

`tests/unit/cleanup.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { UsmDatabase } from '@/db/schema'
import { pruneHeartbeats } from '@/db/cleanup'

describe('pruneHeartbeats', () => {
  let db: UsmDatabase

  beforeEach(async () => {
    db = new UsmDatabase()
    await db.heartbeats.clear()
    await db.monitors.clear()
  })

  it('90日より古いレコードを削除する', async () => {
    const now = Date.now()
    const ninetyOneDaysAgo = now - 91 * 24 * 60 * 60 * 1000
    const eightynNineDaysAgo = now - 89 * 24 * 60 * 60 * 1000

    await db.heartbeats.bulkAdd([
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: ninetyOneDaysAgo },
      { monitor_id: 1, status: 1, ping_ms: 100, message: 'ok', time: eightynNineDaysAgo },
    ])

    await pruneHeartbeats(db)

    const remaining = await db.heartbeats.count()
    expect(remaining).toBe(1)
  })

  it('モニターあたり100,000件を超えた古いレコードを削除する', async () => {
    const now = Date.now()
    const entries = Array.from({ length: 100_005 }, (_, i) => ({
      monitor_id: 1,
      status: 1 as const,
      ping_ms: 100,
      message: 'ok',
      time: now - (100_005 - i) * 1000,
    }))
    await db.heartbeats.bulkAdd(entries)

    await pruneHeartbeats(db)

    const remaining = await db.heartbeats
      .where('monitor_id').equals(1).count()
    expect(remaining).toBeLessThanOrEqual(100_000)
  })
})
```

- [ ] **Step 6: テストが失敗することを確認する**

```bash
npx vitest run tests/unit/cleanup.test.ts
```

Expected: FAIL with "Cannot find module '@/db/cleanup'"

- [ ] **Step 7: src/db/cleanup.ts を実装する**

```typescript
import type { UsmDatabase } from './schema'

const RETENTION_DAYS = 90
const MAX_PER_MONITOR = 100_000

export async function pruneHeartbeats(db: UsmDatabase): Promise<void> {
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000

  // 90日より古いレコードを削除
  await db.heartbeats.where('time').below(cutoff).delete()

  // モニターごとに100,000件上限を適用
  const monitorIds = await db.monitors.toCollection().primaryKeys()
  for (const id of monitorIds) {
    const count = await db.heartbeats.where('monitor_id').equals(id).count()
    if (count > MAX_PER_MONITOR) {
      const excess = count - MAX_PER_MONITOR
      const oldest = await db.heartbeats
        .where('monitor_id').equals(id)
        .sortBy('time')
      const toDelete = oldest.slice(0, excess).map(h => h.id!)
      await db.heartbeats.bulkDelete(toDelete)
    }
  }
}
```

- [ ] **Step 8: テストが通ることを確認する**

```bash
npx vitest run tests/unit/cleanup.test.ts
```

Expected: PASS

- [ ] **Step 9: コミットする**

```bash
git add src/db/ tests/
git commit -m "feat: add IndexedDB schema and heartbeat cleanup"
```

---

## Task 4: HTTP(S) / DNS 監視ロジック

**Files:**
- Create: `src/background/monitor.ts`
- Create: `tests/unit/monitor.test.ts`

- [ ] **Step 1: failing tests を書く**

`tests/unit/monitor.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { checkHttp, checkDns } from '@/background/monitor'

describe('checkHttp', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('200レスポンスでstatus=1を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(null, { status: 200 })
    )
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(1)
    expect(result.ping_ms).toBeGreaterThanOrEqual(0)
    expect(result.message).toBe('200')
  })

  it('500レスポンスでstatus=0を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(null, { status: 500 })
    )
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(0)
    expect(result.message).toBe('500')
  })

  it('fetch失敗でstatus=0を返す', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    const result = await checkHttp('https://example.com', 10_000)
    expect(result.status).toBe(0)
    expect(result.message).toContain('network error')
  })

  it('URLにキャッシュバスタークエリを付与する', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 200 }))
    await checkHttp('https://example.com', 10_000)
    const calledUrl = (vi.mocked(fetch).mock.calls[0][0] as string)
    expect(calledUrl).toMatch(/[?&]_usm=\d+/)
  })
})

describe('checkDns', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('DNS解決成功でstatus=1を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ Status: 0, Answer: [{ data: '1.2.3.4' }] }), { status: 200 })
    )
    const result = await checkDns('example.com', 'https://cloudflare-dns.com/dns-query', 5_000)
    expect(result.status).toBe(1)
  })

  it('DNS解決失敗(Status!=0)でstatus=0を返す', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ Status: 3 }), { status: 200 })
    )
    const result = await checkDns('example.com', 'https://cloudflare-dns.com/dns-query', 5_000)
    expect(result.status).toBe(0)
  })
})
```

- [ ] **Step 2: テストが失敗することを確認する**

```bash
npx vitest run tests/unit/monitor.test.ts
```

Expected: FAIL with "Cannot find module '@/background/monitor'"

- [ ] **Step 3: src/background/monitor.ts を実装する**

```typescript
import type { Heartbeat } from '@/shared/types'

type CheckResult = Pick<Heartbeat, 'status' | 'ping_ms' | 'message'>

export async function checkHttp(url: string, timeoutMs: number): Promise<CheckResult> {
  const cacheBuster = `${url.includes('?') ? '&' : '?'}_usm=${Date.now()}`
  const targetUrl = url + cacheBuster
  const start = performance.now()

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(targetUrl, {
      cache: 'no-store',
      signal: controller.signal,
    })
    clearTimeout(timer)
    const ping_ms = Math.round(performance.now() - start)
    const status = response.status >= 200 && response.status < 400 ? 1 : 0
    return { status, ping_ms, message: String(response.status) }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    return { status: 0, ping_ms, message }
  }
}

export async function checkDns(
  fqdn: string,
  dohProvider: string,
  timeoutMs: number
): Promise<CheckResult> {
  const start = performance.now()
  const dohUrl = `${dohProvider}?name=${encodeURIComponent(fqdn)}&type=A`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(dohUrl, {
      headers: { Accept: 'application/dns-json' },
      signal: controller.signal,
    })
    clearTimeout(timer)
    const ping_ms = Math.round(performance.now() - start)
    const data = await response.json() as { Status: number; Answer?: unknown[] }
    if (data.Status !== 0) {
      return { status: 0, ping_ms, message: `DNS NXDOMAIN (status ${data.Status})` }
    }
    return { status: 1, ping_ms, message: 'resolved' }
  } catch (err) {
    const ping_ms = Math.round(performance.now() - start)
    const message = err instanceof Error ? err.message : String(err)
    return { status: 0, ping_ms, message }
  }
}
```

- [ ] **Step 4: テストが通ることを確認する**

```bash
npx vitest run tests/unit/monitor.test.ts
```

Expected: PASS (7 tests)

- [ ] **Step 5: コミットする**

```bash
git add src/background/monitor.ts tests/unit/monitor.test.ts
git commit -m "feat: add HTTP and DNS monitor check functions"
```

---

## Task 5: リトライ・DOWN判定ロジック

**Files:**
- Create: `src/background/retry.ts`
- Create: `tests/unit/retry.test.ts`

- [ ] **Step 1: failing tests を書く**

`tests/unit/retry.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { checkWithRetry } from '@/background/retry'

describe('checkWithRetry', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('1回目で成功した場合、status=1を返す', async () => {
    const checker = vi.fn().mockResolvedValue({ status: 1, ping_ms: 100, message: '200' })
    const result = await checkWithRetry(checker, 3, 5_000)
    expect(result.status).toBe(1)
    expect(checker).toHaveBeenCalledTimes(1)
  })

  it('1回失敗後に成功した場合、status=1を返す', async () => {
    const checker = vi.fn()
      .mockResolvedValueOnce({ status: 0, ping_ms: 100, message: 'err' })
      .mockResolvedValueOnce({ status: 1, ping_ms: 100, message: '200' })

    const promise = checkWithRetry(checker, 3, 5_000)
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.status).toBe(1)
    expect(checker).toHaveBeenCalledTimes(2)
  })

  it('3回連続失敗でstatus=0(DOWN確定)を返す', async () => {
    const checker = vi.fn()
      .mockResolvedValue({ status: 0, ping_ms: 100, message: 'timeout' })

    const promise = checkWithRetry(checker, 3, 5_000)
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.status).toBe(0)
    expect(checker).toHaveBeenCalledTimes(3)
  })
})
```

- [ ] **Step 2: テストが失敗することを確認する**

```bash
npx vitest run tests/unit/retry.test.ts
```

Expected: FAIL with "Cannot find module '@/background/retry'"

- [ ] **Step 3: src/background/retry.ts を実装する**

```typescript
type CheckResult = { status: 0 | 1; ping_ms: number; message: string }
type Checker = () => Promise<CheckResult>

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export async function checkWithRetry(
  checker: Checker,
  maxAttempts: number,
  retryDelayMs: number
): Promise<CheckResult> {
  let lastResult: CheckResult = { status: 0, ping_ms: 0, message: '' }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelayMs)
    }
    lastResult = await checker()
    if (lastResult.status === 1) {
      return lastResult
    }
  }

  return lastResult
}
```

- [ ] **Step 4: テストが通ることを確認する**

```bash
npx vitest run tests/unit/retry.test.ts
```

Expected: PASS (3 tests)

- [ ] **Step 5: コミットする**

```bash
git add src/background/retry.ts tests/unit/retry.test.ts
git commit -m "feat: add retry and DOWN detection logic"
```

---

## Task 6: SHA-256 URLハッシュユーティリティ

**Files:**
- Create: `src/shared/hash.ts`
- Create: `tests/unit/hash.test.ts`

- [ ] **Step 1: failing tests を書く**

`tests/unit/hash.test.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { hashUrl } from '@/shared/hash'

describe('hashUrl', () => {
  it('pathモード: フルURLをハッシュする', async () => {
    const hash = await hashUrl('https://example.com/api/v1', 'path')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('fqdnモード: FQDNのみをハッシュする', async () => {
    const hash = await hashUrl('https://example.com/api/v1', 'fqdn')
    const expected = await hashUrl('example.com', 'path')
    expect(hash).toBe(expected)
  })

  it('domainモード: 登録ドメインのみをハッシュする', async () => {
    const hash = await hashUrl('https://sub.example.com/path', 'domain')
    const expected = await hashUrl('example.com', 'path')
    expect(hash).toBe(expected)
  })

  it('同じ入力は常に同じハッシュを返す', async () => {
    const h1 = await hashUrl('https://example.com', 'path')
    const h2 = await hashUrl('https://example.com', 'path')
    expect(h1).toBe(h2)
  })
})
```

- [ ] **Step 2: テストが失敗することを確認する**

```bash
npx vitest run tests/unit/hash.test.ts
```

Expected: FAIL with "Cannot find module '@/shared/hash'"

- [ ] **Step 3: src/shared/hash.ts を実装する**

```typescript
import type { HashMode } from './types'

export async function hashUrl(url: string, mode: HashMode): Promise<string> {
  const input = extractHashInput(url, mode)
  const encoded = new TextEncoder().encode(input)
  const buffer = await crypto.subtle.digest('SHA-256', encoded)
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

function extractHashInput(url: string, mode: HashMode): string {
  if (mode === 'path') return url

  try {
    const parsed = new URL(url.includes('://') ? url : `https://${url}`)
    if (mode === 'fqdn') return parsed.hostname
    // domain: strip subdomains (keep last two labels)
    const parts = parsed.hostname.split('.')
    return parts.length > 2 ? parts.slice(-2).join('.') : parsed.hostname
  } catch {
    return url
  }
}
```

- [ ] **Step 4: テストが通ることを確認する**

```bash
npx vitest run tests/unit/hash.test.ts
```

Expected: PASS (4 tests)

- [ ] **Step 5: コミットする**

```bash
git add src/shared/hash.ts tests/unit/hash.test.ts
git commit -m "feat: add SHA-256 URL hash utility"
```

---

## Task 7: USH レポーター

**Files:**
- Create: `src/background/reporter.ts`
- Create: `tests/unit/reporter.test.ts`

- [ ] **Step 1: failing tests を書く**

`tests/unit/reporter.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { sendReport } from '@/background/reporter'
import type { Heartbeat, Monitor, UshConfig } from '@/shared/types'

const monitor: Monitor = {
  id: 1,
  name: 'Test',
  type: 'http',
  url: 'https://example.com',
  hash_mode: 'path',
  interval_sec: 60,
  active: true,
}

const heartbeat: Heartbeat = {
  monitor_id: 1,
  status: 1,
  ping_ms: 100,
  message: '200',
  time: 1718912345000,
}

const ushConfig: UshConfig = {
  endpoint: 'https://test.ush.example.com',
  api_key: 'test-api-key',
}

describe('sendReport', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ accepted: 1, rejected: 0 }), { status: 200 })
    ))
  })

  it('正しいエンドポイントにPOSTする', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      'https://test.ush.example.com/v1/report',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('Bearerトークンを送信する', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit
    expect((opts.headers as Record<string, string>)['Authorization']).toBe('Bearer test-api-key')
  })

  it('URLの平文を送信せず、ハッシュを送信する', async () => {
    await sendReport(ushConfig, monitor, heartbeat, 'usm')
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit
    const body = JSON.parse(opts.body as string)
    const urlHash = body.monitors[0].url_hash as string
    expect(urlHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(body)).not.toContain('example.com')
  })

  it('fetch失敗でもエラーをthrowしない', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    await expect(sendReport(ushConfig, monitor, heartbeat, 'usm')).resolves.not.toThrow()
  })
})
```

- [ ] **Step 2: テストが失敗することを確認する**

```bash
npx vitest run tests/unit/reporter.test.ts
```

Expected: FAIL

- [ ] **Step 3: src/background/reporter.ts を実装する**

```typescript
import type { Heartbeat, Monitor, UshConfig } from '@/shared/types'
import { hashUrl } from '@/shared/hash'

type ProbeType = 'usm' | 'usp'

export async function sendReport(
  ush: UshConfig,
  monitor: Monitor,
  heartbeat: Heartbeat,
  probeType: ProbeType
): Promise<void> {
  try {
    const urlHash = await hashUrl(monitor.url, monitor.hash_mode)
    const body = {
      schema: '1',
      probe_type: probeType,
      timestamp: Math.floor(heartbeat.time / 1000),
      monitors: [
        {
          url_hash: urlHash,
          hash_mode: monitor.hash_mode,
          monitor_type: monitor.type,
          status: heartbeat.status,
          ping_ms: heartbeat.ping_ms,
          message: heartbeat.message,
        },
      ],
    }

    await fetch(`${ush.endpoint}/v1/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ush.api_key}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    // USH送信失敗は監視処理に影響させない
  }
}
```

- [ ] **Step 4: テストが通ることを確認する**

```bash
npx vitest run tests/unit/reporter.test.ts
```

Expected: PASS (4 tests)

- [ ] **Step 5: コミットする**

```bash
git add src/background/reporter.ts tests/unit/reporter.test.ts
git commit -m "feat: add USH reporter"
```

---

## Task 8: Service Worker エントリーポイント

**Files:**
- Create: `src/background/index.ts`

(このファイルはブラウザランタイムに依存するためユニットテストは行わない。手動動作確認で代替する。)

- [ ] **Step 1: src/background/index.ts を作成する**

```typescript
import { db } from '@/db'
import { pruneHeartbeats } from '@/db/cleanup'
import { checkHttp, checkDns } from './monitor'
import { checkWithRetry } from './retry'
import { sendReport } from './reporter'
import type { Monitor, AppSettings } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'

const ALARM_NAME = 'usm-tick'
const RETRY_DELAY_MS = 5_000
const MAX_ATTEMPTS = 3

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 })
})

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return
  await runMonitoringCycle()
})

async function runMonitoringCycle(): Promise<void> {
  const monitors = await db.monitors.where('active').equals(1).toArray()
  const settings = await getSettings()

  await Promise.allSettled(monitors.map(m => runMonitor(m, settings)))
  await pruneHeartbeats(db)
}

async function runMonitor(monitor: Monitor, settings: AppSettings): Promise<void> {
  const now = Date.now()
  const checker = monitor.type === 'http'
    ? () => checkHttp(monitor.url, 10_000)
    : () => checkDns(monitor.url, settings.doh_provider, 5_000)

  const result = await checkWithRetry(checker, MAX_ATTEMPTS, RETRY_DELAY_MS)

  const heartbeat = {
    monitor_id: monitor.id!,
    status: result.status,
    ping_ms: result.ping_ms,
    message: result.message,
    time: now,
  }
  await db.heartbeats.add(heartbeat)

  await notifyIfChanged(monitor, result.status)

  if (settings.ush) {
    await sendReport(settings.ush, monitor, heartbeat, 'usm')
  }
}

async function notifyIfChanged(monitor: Monitor, newStatus: 0 | 1): Promise<void> {
  const prev = await db.heartbeats
    .where('monitor_id').equals(monitor.id!)
    .reverse()
    .offset(1)
    .first()

  if (!prev || prev.status === newStatus) return

  const title = newStatus === 1
    ? `✅ ${monitor.name} が復旧しました`
    : `🔴 ${monitor.name} がダウンしました`

  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title,
    message: monitor.url,
  })
}

async function getSettings(): Promise<AppSettings> {
  return new Promise(resolve => {
    chrome.storage.local.get('settings', (result) => {
      resolve({ ...DEFAULT_SETTINGS, ...(result['settings'] ?? {}) })
    })
  })
}
```

- [ ] **Step 2: コミットする**

```bash
git add src/background/index.ts
git commit -m "feat: add Service Worker monitoring cycle"
```

---

## Task 9: ダッシュボード HTML + Vue エントリーポイント

**Files:**
- Create: `src/dashboard/index.html`
- Create: `src/dashboard/main.ts`
- Create: `src/dashboard/App.vue`
- Modify: `manifest.json` (chrome_url_overrides または web_accessible_resources)

- [ ] **Step 1: Tailwind CSS をインストールする**

```bash
npm install -D tailwindcss @tailwindcss/vite
```

- [ ] **Step 2: vite.config.ts に Tailwind プラグインを追加する**

`vite.config.ts` の plugins 配列に追加:

```typescript
import tailwindcss from '@tailwindcss/vite'

// plugins: [
//   vue(),
//   tailwindcss(),   // ← 追加
//   crx({ manifest }),
// ]
```

vite.config.ts 全体:

```typescript
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import manifest from './manifest.json'
import path from 'path'

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    crx({ manifest }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
})
```

- [ ] **Step 3: src/dashboard/index.html を作成する**

```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Uptime Serverless Monitor</title>
</head>
<body class="bg-gray-950 text-gray-100 min-h-screen">
  <div id="app"></div>
  <script type="module" src="./main.ts"></script>
</body>
</html>
```

- [ ] **Step 4: src/dashboard/main.ts を作成する**

```typescript
import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

createApp(App).mount('#app')
```

- [ ] **Step 5: src/dashboard/style.css を作成する**

```css
@import "tailwindcss";
```

- [ ] **Step 6: src/dashboard/App.vue のスケルトンを作成する**

```vue
<script setup lang="ts">
import { ref } from 'vue'
import MonitorList from './components/MonitorList.vue'
import SettingsPanel from './components/SettingsPanel.vue'

const showSettings = ref(false)
</script>

<template>
  <div class="max-w-5xl mx-auto p-6">
    <header class="flex items-center justify-between mb-8">
      <h1 class="text-2xl font-bold text-white">Uptime Serverless Monitor</h1>
      <button
        class="text-sm text-gray-400 hover:text-white transition"
        @click="showSettings = !showSettings"
      >
        Settings
      </button>
    </header>

    <SettingsPanel v-if="showSettings" @close="showSettings = false" />
    <MonitorList v-else />
  </div>
</template>
```

- [ ] **Step 7: manifest.json に dashboard を登録する**

`manifest.json` に追加:

```json
{
  "chrome_url_overrides": {},
  "web_accessible_resources": [
    {
      "resources": ["src/dashboard/index.html"],
      "matches": ["<all_urls>"]
    }
  ],
  "action": {
    "default_title": "Uptime Serverless Monitor",
    "default_popup": "src/dashboard/index.html"
  }
}
```

manifest.json 全体 (action を popup に変更):

```json
{
  "manifest_version": 3,
  "name": "Uptime Serverless Monitor",
  "version": "0.1.0",
  "description": "Browser-based uptime monitoring using Service Worker",
  "permissions": [
    "alarms",
    "notifications",
    "storage",
    "identity"
  ],
  "host_permissions": ["<all_urls>"],
  "background": {
    "service_worker": "src/background/index.ts",
    "type": "module"
  },
  "action": {
    "default_title": "Uptime Serverless Monitor",
    "default_popup": "src/dashboard/index.html"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'self'"
  }
}
```

- [ ] **Step 8: コミットする**

```bash
git add src/dashboard/ manifest.json vite.config.ts
git commit -m "feat: add dashboard HTML and Vue entry point"
```

---

## Task 10: Vue composables (useMonitors / useHeartbeats)

**Files:**
- Create: `src/dashboard/composables/useMonitors.ts`
- Create: `src/dashboard/composables/useHeartbeats.ts`

- [ ] **Step 1: src/dashboard/composables/useMonitors.ts を作成する**

```typescript
import { ref, onMounted } from 'vue'
import { db } from '@/db'
import type { Monitor } from '@/shared/types'

export function useMonitors() {
  const monitors = ref<Monitor[]>([])
  const loading = ref(true)

  async function load() {
    monitors.value = await db.monitors.orderBy('id').toArray()
    loading.value = false
  }

  async function addMonitor(monitor: Omit<Monitor, 'id'>) {
    await db.monitors.add(monitor)
    await load()
  }

  async function updateMonitor(id: number, changes: Partial<Monitor>) {
    await db.monitors.update(id, changes)
    await load()
  }

  async function deleteMonitor(id: number) {
    await db.monitors.delete(id)
    await db.heartbeats.where('monitor_id').equals(id).delete()
    await load()
  }

  async function toggleActive(id: number, active: boolean) {
    await updateMonitor(id, { active })
  }

  // IndexedDBの変更をリアクティブに検知（ダッシュボードが開いている場合）
  db.monitors.hook('creating', () => void load())
  db.monitors.hook('updating', () => void load())
  db.monitors.hook('deleting', () => void load())

  onMounted(load)

  return { monitors, loading, addMonitor, updateMonitor, deleteMonitor, toggleActive }
}
```

- [ ] **Step 2: src/dashboard/composables/useHeartbeats.ts を作成する**

```typescript
import { ref, onMounted } from 'vue'
import { db } from '@/db'
import type { Heartbeat } from '@/shared/types'

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000

export function useHeartbeats(monitorId: number) {
  const heartbeats = ref<Heartbeat[]>([])
  const loading = ref(true)

  async function load() {
    const cutoff = Date.now() - NINETY_DAYS_MS
    heartbeats.value = await db.heartbeats
      .where('monitor_id').equals(monitorId)
      .and(h => h.time >= cutoff)
      .sortBy('time')
    loading.value = false
  }

  db.heartbeats.hook('creating', () => void load())

  onMounted(load)

  return { heartbeats, loading }
}
```

- [ ] **Step 3: コミットする**

```bash
git add src/dashboard/composables/
git commit -m "feat: add Vue composables for monitors and heartbeats"
```

---

## Task 11: HeartbeatBar コンポーネント

**Files:**
- Create: `src/dashboard/components/HeartbeatBar.vue`

- [ ] **Step 1: src/dashboard/components/HeartbeatBar.vue を作成する**

```vue
<script setup lang="ts">
import { computed } from 'vue'
import type { Heartbeat } from '@/shared/types'

const props = defineProps<{
  heartbeats: Heartbeat[]
}>()

// 90日分のスロット（日単位）を生成
const DAYS = 90
const slots = computed(() => {
  const now = Date.now()
  return Array.from({ length: DAYS }, (_, i) => {
    const dayStart = now - (DAYS - i) * 24 * 60 * 60 * 1000
    const dayEnd = dayStart + 24 * 60 * 60 * 1000
    const dayBeats = props.heartbeats.filter(h => h.time >= dayStart && h.time < dayEnd)
    if (dayBeats.length === 0) return 'empty'
    return dayBeats.some(h => h.status === 0) ? 'down' : 'up'
  })
})

const uptime = computed(() => {
  const filled = slots.value.filter(s => s !== 'empty')
  if (filled.length === 0) return null
  const upCount = filled.filter(s => s === 'up').length
  return Math.round((upCount / filled.length) * 1000) / 10
})
</script>

<template>
  <div class="space-y-1">
    <div class="flex gap-px">
      <div
        v-for="(slot, i) in slots"
        :key="i"
        class="h-8 flex-1 rounded-sm"
        :class="{
          'bg-green-500': slot === 'up',
          'bg-red-500': slot === 'down',
          'bg-gray-700': slot === 'empty',
        }"
        :title="slot"
      />
    </div>
    <div class="flex justify-between text-xs text-gray-500">
      <span>90 days ago</span>
      <span v-if="uptime !== null" class="text-gray-400">{{ uptime }}% uptime</span>
      <span>Today</span>
    </div>
  </div>
</template>
```

- [ ] **Step 2: コミットする**

```bash
git add src/dashboard/components/HeartbeatBar.vue
git commit -m "feat: add HeartbeatBar component"
```

---

## Task 12: ResponseTimeChart コンポーネント

**Files:**
- Create: `src/dashboard/components/ResponseTimeChart.vue`

- [ ] **Step 1: src/dashboard/components/ResponseTimeChart.vue を作成する**

```vue
<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { Chart, LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Filler } from 'chart.js'
import 'chartjs-adapter-date-fns'
import type { Heartbeat } from '@/shared/types'

Chart.register(LineController, LineElement, PointElement, LinearScale, TimeScale, Tooltip, Filler)

const props = defineProps<{
  heartbeats: Heartbeat[]
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
let chart: Chart | null = null

function buildChart() {
  if (!canvasRef.value) return
  if (chart) chart.destroy()

  const data = props.heartbeats
    .filter(h => h.status === 1)
    .slice(-200)
    .map(h => ({ x: h.time, y: h.ping_ms }))

  chart = new Chart(canvasRef.value, {
    type: 'line',
    data: {
      datasets: [{
        data,
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34,197,94,0.1)',
        fill: true,
        tension: 0.3,
        pointRadius: 2,
      }],
    },
    options: {
      responsive: true,
      scales: {
        x: { type: 'time', ticks: { color: '#6b7280' }, grid: { color: '#1f2937' } },
        y: { ticks: { color: '#6b7280' }, grid: { color: '#1f2937' }, title: { display: true, text: 'ms', color: '#6b7280' } },
      },
      plugins: { legend: { display: false } },
    },
  })
}

onMounted(buildChart)
watch(() => props.heartbeats, buildChart)
</script>

<template>
  <canvas ref="canvasRef" class="w-full" height="120" />
</template>
```

- [ ] **Step 2: chartjs-adapter-date-fns をインストールする**

```bash
npm install chart.js chartjs-adapter-date-fns date-fns
```

- [ ] **Step 3: コミットする**

```bash
git add src/dashboard/components/ResponseTimeChart.vue
git commit -m "feat: add ResponseTimeChart component"
```

---

## Task 13: MonitorCard / MonitorList コンポーネント

**Files:**
- Create: `src/dashboard/components/MonitorCard.vue`
- Create: `src/dashboard/components/MonitorList.vue`
- Create: `src/dashboard/components/AddMonitorModal.vue`

- [ ] **Step 1: src/dashboard/components/MonitorCard.vue を作成する**

```vue
<script setup lang="ts">
import { computed } from 'vue'
import type { Monitor, Heartbeat } from '@/shared/types'
import HeartbeatBar from './HeartbeatBar.vue'
import ResponseTimeChart from './ResponseTimeChart.vue'
import { useHeartbeats } from '../composables/useHeartbeats'

const props = defineProps<{
  monitor: Monitor
}>()

const emit = defineEmits<{
  toggle: [id: number, active: boolean]
  delete: [id: number]
}>()

const { heartbeats } = useHeartbeats(props.monitor.id!)

const latestStatus = computed(() => {
  if (heartbeats.value.length === 0) return null
  return heartbeats.value[heartbeats.value.length - 1].status
})

const latestPing = computed(() => {
  if (heartbeats.value.length === 0) return null
  const last = heartbeats.value[heartbeats.value.length - 1]
  return last.status === 1 ? last.ping_ms : null
})
</script>

<template>
  <div class="bg-gray-900 rounded-xl p-5 space-y-4">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-3">
        <span
          class="w-3 h-3 rounded-full"
          :class="{
            'bg-green-500': latestStatus === 1,
            'bg-red-500': latestStatus === 0,
            'bg-gray-600': latestStatus === null,
          }"
        />
        <div>
          <h3 class="font-semibold text-white">{{ monitor.name }}</h3>
          <p class="text-xs text-gray-500 truncate max-w-xs">{{ monitor.url }}</p>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <span v-if="latestPing !== null" class="text-sm text-gray-400">{{ latestPing }}ms</span>
        <span class="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-400">{{ monitor.type.toUpperCase() }}</span>
        <label class="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            class="sr-only peer"
            :checked="monitor.active"
            @change="emit('toggle', monitor.id!, !monitor.active)"
          />
          <div class="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:bg-green-600 after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
        </label>
        <button
          class="text-gray-600 hover:text-red-400 transition text-sm"
          @click="emit('delete', monitor.id!)"
        >✕</button>
      </div>
    </div>
    <HeartbeatBar :heartbeats="heartbeats" />
    <ResponseTimeChart :heartbeats="heartbeats" />
  </div>
</template>
```

- [ ] **Step 2: src/dashboard/components/AddMonitorModal.vue を作成する**

```vue
<script setup lang="ts">
import { ref } from 'vue'
import type { Monitor } from '@/shared/types'

const emit = defineEmits<{
  add: [monitor: Omit<Monitor, 'id'>]
  close: []
}>()

const name = ref('')
const type = ref<'http' | 'dns'>('http')
const url = ref('')
const interval = ref(60)
const hashMode = ref<'path' | 'fqdn' | 'domain'>('path')

function submit() {
  if (!name.value || !url.value) return
  emit('add', {
    name: name.value,
    type: type.value,
    url: url.value,
    hash_mode: hashMode.value,
    interval_sec: interval.value,
    active: true,
  })
  emit('close')
}
</script>

<template>
  <div class="fixed inset-0 bg-black/60 flex items-center justify-center z-50" @click.self="emit('close')">
    <div class="bg-gray-900 rounded-xl p-6 w-full max-w-md space-y-4">
      <h2 class="text-lg font-semibold text-white">監視を追加</h2>

      <div class="space-y-3">
        <input v-model="name" placeholder="表示名" class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500" />

        <div class="flex gap-2">
          <button
            v-for="t in ['http', 'dns'] as const"
            :key="t"
            class="flex-1 py-2 rounded-lg text-sm font-medium transition"
            :class="type === t ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400'"
            @click="type = t"
          >{{ t.toUpperCase() }}</button>
        </div>

        <input
          v-model="url"
          :placeholder="type === 'http' ? 'https://example.com' : 'example.com'"
          class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        />

        <div class="flex gap-2 items-center">
          <label class="text-sm text-gray-400 w-24">間隔 (秒)</label>
          <input v-model.number="interval" type="number" min="60" step="60" class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500" />
        </div>

        <div class="flex gap-2 items-center">
          <label class="text-sm text-gray-400 w-24">ハッシュ粒度</label>
          <select v-model="hashMode" class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none">
            <option value="path">path (フルURL)</option>
            <option value="fqdn">fqdn (ホスト名)</option>
            <option value="domain">domain (ドメイン)</option>
          </select>
        </div>
      </div>

      <div class="flex gap-2 justify-end">
        <button class="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white transition" @click="emit('close')">キャンセル</button>
        <button class="px-4 py-2 rounded-lg text-sm bg-green-600 text-white hover:bg-green-500 transition" @click="submit">追加</button>
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 3: src/dashboard/components/MonitorList.vue を作成する**

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { useMonitors } from '../composables/useMonitors'
import MonitorCard from './MonitorCard.vue'
import AddMonitorModal from './AddMonitorModal.vue'

const { monitors, loading, addMonitor, toggleActive, deleteMonitor } = useMonitors()
const showAddModal = ref(false)
</script>

<template>
  <div class="space-y-4">
    <div class="flex justify-between items-center">
      <p v-if="!loading && monitors.length === 0" class="text-gray-500 text-sm">
        監視対象がありません。最初の監視を追加してください。
      </p>
      <div v-else />
      <button
        class="px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg text-sm font-medium transition"
        @click="showAddModal = true"
      >+ 監視を追加</button>
    </div>

    <div v-if="loading" class="text-gray-500 text-sm">読み込み中...</div>

    <div v-else class="space-y-4">
      <MonitorCard
        v-for="monitor in monitors"
        :key="monitor.id"
        :monitor="monitor"
        @toggle="toggleActive"
        @delete="deleteMonitor"
      />
    </div>

    <AddMonitorModal
      v-if="showAddModal"
      @add="addMonitor"
      @close="showAddModal = false"
    />
  </div>
</template>
```

- [ ] **Step 4: コミットする**

```bash
git add src/dashboard/components/
git commit -m "feat: add MonitorCard, MonitorList, AddMonitorModal components"
```

---

## Task 14: SettingsPanel (USH連携・エクスポート)

**Files:**
- Create: `src/dashboard/components/SettingsPanel.vue`

- [ ] **Step 1: src/dashboard/components/SettingsPanel.vue を作成する**

```vue
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { db } from '@/db'
import type { AppSettings, UshConfig } from '@/shared/types'
import { DEFAULT_SETTINGS } from '@/shared/types'

const emit = defineEmits<{ close: [] }>()

const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
const saved = ref(false)

onMounted(() => {
  chrome.storage.local.get('settings', (result) => {
    if (result['settings']) {
      settings.value = { ...DEFAULT_SETTINGS, ...result['settings'] }
    }
  })
})

function save() {
  chrome.storage.local.set({ settings: settings.value })
  saved.value = true
  setTimeout(() => { saved.value = false }, 2000)
}

async function exportForUsp() {
  const monitors = await db.monitors.toArray()
  const exportData = {
    schema: '1',
    ush: settings.value.ush ?? undefined,
    monitors,
  }
  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'usm-config.json'
  a.click()
  URL.revokeObjectURL(url)
}

async function clearAllData() {
  if (!confirm('全データを削除しますか？この操作は元に戻せません。')) return
  await db.heartbeats.clear()
  await db.monitors.clear()
  chrome.storage.local.clear()
  emit('close')
}

const ushEndpoint = ref('')
const ushApiKey = ref('')

onMounted(() => {
  chrome.storage.local.get('settings', (result) => {
    const s = result['settings'] as AppSettings | undefined
    if (s?.ush) {
      ushEndpoint.value = s.ush.endpoint
      ushApiKey.value = s.ush.api_key
    }
  })
})

function saveUsh() {
  if (ushEndpoint.value && ushApiKey.value) {
    settings.value.ush = { endpoint: ushEndpoint.value, api_key: ushApiKey.value }
  } else {
    delete settings.value.ush
  }
  save()
}
</script>

<template>
  <div class="bg-gray-900 rounded-xl p-6 space-y-6">
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold text-white">設定</h2>
      <button class="text-gray-400 hover:text-white transition" @click="emit('close')">✕</button>
    </div>

    <!-- DoH設定 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">DNS over HTTPS</h3>
      <div class="flex items-center gap-3">
        <label class="relative inline-flex items-center cursor-pointer">
          <input type="checkbox" class="sr-only peer" v-model="settings.doh_enabled" @change="save" />
          <div class="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:bg-green-600 after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-4" />
        </label>
        <span class="text-sm text-gray-400">DoH を有効にする</span>
      </div>
      <input
        v-if="settings.doh_enabled"
        v-model="settings.doh_provider"
        placeholder="https://cloudflare-dns.com/dns-query"
        class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
        @blur="save"
      />
    </section>

    <!-- USH連携 -->
    <section class="space-y-3">
      <h3 class="text-sm font-medium text-gray-300">USH 連携（オプション）</h3>
      <input v-model="ushEndpoint" placeholder="https://your.ush.example.com" class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500" />
      <input v-model="ushApiKey" type="password" placeholder="API Key" class="w-full bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500" />
      <button class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition" @click="saveUsh">
        {{ saved ? '保存しました ✓' : 'USH設定を保存' }}
      </button>
    </section>

    <!-- USPエクスポート -->
    <section class="space-y-2">
      <h3 class="text-sm font-medium text-gray-300">USP 用設定エクスポート</h3>
      <p class="text-xs text-gray-500">監視設定をJSONファイルとしてエクスポートし、USPに引き渡せます。</p>
      <button class="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg text-sm transition" @click="exportForUsp">
        設定をエクスポート
      </button>
    </section>

    <!-- データ削除 -->
    <section class="space-y-2 border-t border-gray-800 pt-4">
      <h3 class="text-sm font-medium text-red-400">データ削除</h3>
      <p class="text-xs text-gray-500">全ての監視設定と計測データをローカルから削除します。</p>
      <button class="px-4 py-2 bg-red-900 hover:bg-red-800 text-red-200 rounded-lg text-sm transition" @click="clearAllData">
        全データを削除
      </button>
    </section>
  </div>
</template>
```

- [ ] **Step 2: コミットする**

```bash
git add src/dashboard/components/SettingsPanel.vue
git commit -m "feat: add SettingsPanel with USH config and USP export"
```

---

## Task 15: ビルド確認とスモークテスト

**Files:** なし（検証のみ）

- [ ] **Step 1: 全テストを実行する**

```bash
npx vitest run
```

Expected: 全テストが PASS する

- [ ] **Step 2: TypeScript の型チェックを実行する**

```bash
npx tsc --noEmit
```

Expected: エラーなし

- [ ] **Step 3: プロダクションビルドを実行する**

```bash
npm run build
```

Expected: `dist/` ディレクトリが生成される

- [ ] **Step 4: Chrome に読み込んで動作確認する**

1. Chrome で `chrome://extensions` を開く
2. 「デベロッパーモード」を有効にする
3. 「パッケージ化されていない拡張機能を読み込む」で `dist/` を選択する
4. 拡張機能アイコンをクリックしてダッシュボードが開くことを確認する
5. 「+ 監視を追加」ボタンをクリックしてモーダルが表示されることを確認する
6. テスト用のHTTPモニター（例: `https://example.com`）を追加し、1分後にハートビートが記録されることを確認する

- [ ] **Step 5: 最終コミット**

```bash
git add -A
git commit -m "chore: verify build and smoke test complete"
```

---

## カバレッジ確認（仕様 vs. 実装）

| 仕様項目 | タスク |
|---|---|
| HTTP(S)監視 + キャッシュバスター | Task 4 |
| DNS/DoH監視 | Task 4 |
| タイムアウト10秒/5秒 | Task 4 |
| 3回リトライ・DOWN判定 | Task 5 |
| chrome.alarms 1分ごと起動 | Task 8 |
| IndexedDB (monitors / heartbeats) | Task 3 |
| 90日/100,000件クリーンアップ | Task 3 |
| UP/DOWN変化時のChrome通知 | Task 8 |
| ハートビートバー (90日) | Task 11 |
| レスポンスタイムグラフ | Task 12 |
| USHレポート (SHA-256ハッシュ) | Task 6, 7 |
| USP用JSONエクスポート | Task 14 |
| DoH設定変更 | Task 14 |
| データ完全削除UI | Task 14 |
| 監視 追加/有効化/削除UI | Task 13 |
