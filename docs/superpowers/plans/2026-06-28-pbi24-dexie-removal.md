# PBI-24: Dexie 残留コード除去 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PBI-24（SQLite Wasm 移行）の残タスクを完了し、Dexie への直接アクセスを全コードから排除する。

**Architecture:** `src/offscreen/worker.ts` + `src/db/sqlite-client.ts` は既に実装済み。残りは SettingsPanel.vue が `import('@/db')` で Dexie を直接使っている部分を sqliteClient に置き換え、未使用の Dexie ファイルを削除する。`migration.ts` と `schema.ts` は移行完了後も Dexie データ読み込みに必要なので残す。

**Tech Stack:** TypeScript, Vue 3, Vitest, `@subframe7536/sqlite-wasm`, Dexie (migration のみ)

---

## 現状分析

### Dexie 依存の残存箇所

| ファイル | 用途 | 判断 |
|----------|------|------|
| `src/db/index.ts` | `new UsmDatabase()` を export | **削除** — SettingsPanel 以外では未使用 |
| `src/db/schema.ts` | Dexie schema クラス | **残す** — migration.ts が利用 |
| `src/db/migration.ts` | Dexie → SQLite 移行 | **残す** — 移行フローに必要 |
| `src/db/cleanup.ts` | Dexie pruneHeartbeats | **削除** — 生産コード未使用（sqlite-cleanup.test.ts は別実装） |
| `src/db/interface.ts` | DbInterface 型定義 | **残す** — sqlite-client.ts が実装 |
| `src/db/sqlite-client.ts` | SW→Offscreen クライアント | **残す** — 本体 |
| `src/dashboard/components/SettingsPanel.vue` | `import('@/db')` で 3 箇所 | **修正** — sqliteClient に置換 |
| `tests/unit/cleanup.test.ts` | Dexie pruneHeartbeats テスト | **削除** — cleanup.ts と同時に |

### 追加が必要なプロトコル

SettingsPanel.vue の 3 つの操作を sqliteClient 経由で実行するために、worker.ts に新しいリクエストタイプを追加:

1. **`db.purge`** — 全テーブルのデータを削除（`clearAllData` 用）
2. **`monitors.import`** — 複数モニターを一括インポート（`importFromFile` 用）

`exportForUsp` は `monitors.getAll` で既にカバー。

---

## Task 1: Protocol に `db.purge` / `monitors.import` を追加

**Files:**
- Modify: `src/offscreen/protocol.ts`

- [ ] **Step 1: プロトコルに新しいリクエストタイプを追加**

```ts
// src/offscreen/protocol.ts の DbRequest ユニオンに追加:
| { type: 'db.purge' }
| { type: 'monitors.import'; monitors: Omit<Monitor, 'id'>[] }
```

完全なファイル:

```ts
import type { Monitor, Heartbeat, Maintenance, RetentionMode } from '@/shared/types'

export type DbRequest =
  | { type: 'monitors.getAll' }
  | { type: 'monitors.add'; payload: Omit<Monitor, 'id'> }
  | { type: 'monitors.update'; id: number; payload: Partial<Monitor> }
  | { type: 'monitors.delete'; id: number }
  | { type: 'monitors.import'; monitors: Omit<Monitor, 'id'>[] }
  | { type: 'heartbeats.add'; payload: Omit<Heartbeat, 'id'> }
  | { type: 'heartbeats.query'; monitor_id: number; since: number; mode: RetentionMode }
  | { type: 'heartbeats.recent'; monitor_id: number; limit: number }
  | { type: 'heartbeats.rollup'; now: number; mode: RetentionMode }
  | { type: 'maintenances.getAll' }
  | { type: 'maintenances.add'; payload: Omit<Maintenance, 'id'> }
  | { type: 'maintenances.update'; id: number; payload: Partial<Maintenance> }
  | { type: 'maintenances.delete'; id: number }
  | { type: 'db.migrate'; dexieData: DexieDump }
  | { type: 'db.purge' }
  | { type: 'db.ping' }

export type DbResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string }

export interface DexieDump {
  monitors: Monitor[]
  heartbeats: Heartbeat[]
  maintenances: Maintenance[]
}

export interface OffscreenMessage {
  target: 'offscreen'
  requestId: string
  request: DbRequest
}

export interface OffscreenResponse {
  requestId: string
  response: DbResponse
}
```

- [ ] **Step 2: テストを実行して既存テストがパスすることを確認**

Run: `npx vitest run tests/unit/offscreen-message-protocol.test.ts`
Expected: PASS

---

## Task 2: Worker に `db.purge` / `monitors.import` ハンドラを追加

**Files:**
- Modify: `src/offscreen/worker.ts`

- [ ] **Step 1: `monitors.import` ハンドラを `handle` 関数の switch 文に追加**

`case 'db.migrate':` の直後に追加:

```ts
      case 'monitors.import': {
        await db.run('BEGIN')
        try {
          let imported = 0
          for (const m of req.monitors) {
            await db.run(
              `INSERT INTO monitors
                (name,type,url,hash_mode,interval_sec,active,max_response_ms,keyword,keyword_absent,json_path,expected_value,tags,push_token)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
              monitorToValues(m as Monitor)
            )
            imported++
          }
          await db.run('COMMIT')
          return { ok: true, data: { count: imported } }
        } catch (err) {
          await db.run('ROLLBACK')
          throw err
        }
      }
```

- [ ] **Step 2: `db.purge` ハンドラを追加**

`monitors.import` の後に追加:

```ts
      case 'db.purge': {
        await db.run('BEGIN')
        try {
          await db.run('DELETE FROM heartbeats')
          await db.run('DELETE FROM heartbeats_hourly')
          await db.run('DELETE FROM heartbeats_daily')
          await db.run('DELETE FROM heartbeats_weekly')
          await db.run('DELETE FROM maintenances')
          await db.run('DELETE FROM monitors')
          try {
            await db.run('DELETE FROM sqlite_sequence')
          } catch { /* may not exist */ }
          await db.run('COMMIT')
          return { ok: true, data: null }
        } catch (err) {
          await db.run('ROLLBACK')
          throw err
        }
      }
```

- [ ] **Step 3: テストを実行**

Run: `npx vitest run tests/unit/offscreen-worker.test.ts`
Expected: PASS

---

## Task 3: SQLiteClient に `dbPurge` / `monitorsImport` メソッドを追加

**Files:**
- Modify: `src/db/sqlite-client.ts`

- [ ] **Step 1: `sqliteClient` オブジェクトに新しいメソッドを追加**

```ts
// src/db/sqlite-client.ts の sqliteClient オブジェクトに追加:

  monitorsImport: (monitors: Omit<Monitor, 'id'>[]) =>
    send<{ count: number }>({ type: 'monitors.import', monitors }),

  dbPurge: () => send<void>({ type: 'db.purge' }),
```

- [ ] **Step 2: DbInterface に新しいメソッドの型を追加**

`src/db/interface.ts` に追加:

```ts
  // bulk operations
  monitorsImport(monitors: Omit<Monitor, 'id'>[]): Promise<{ count: number }>
  dbPurge(): Promise<void>
```

- [ ] **Step 3: テストを実行**

Run: `npx vitest run tests/unit/sqlite-client.test.ts`
Expected: PASS

---

## Task 4: SettingsPanel.vue を sqliteClient に移行

**Files:**
- Modify: `src/dashboard/components/SettingsPanel.vue`

- [ ] **Step 1: `exportForUsp` を修正**

```ts
// Before:
async function exportForUsp() {
  const { db } = await import('@/db')
  const monitors = await db.monitors.toArray()
  // ...

// After:
import { sqliteClient as db } from '@/db/sqlite-client'

async function exportForUsp() {
  const monitors = await db.monitorsGetAll()
  // ...
```

- [ ] **Step 2: `importFromFile` を修正**

```ts
// Before:
    const { db } = await import('@/db')
    for (const monitor of parsed.monitors) {
      await db.monitors.add(monitor)
    }

// After:
    await db.monitorsImport(parsed.monitors)
```

- [ ] **Step 3: `clearAllData` を修正**

```ts
// Before:
async function clearAllData() {
  if (!confirm('全データを削除しますか？この操作は元に戻せません。')) return
  const { db } = await import('@/db')
  await db.heartbeats.clear()
  await db.monitors.clear()
  chrome.storage.local.clear()
  emit('close')
}

// After:
async function clearAllData() {
  if (!confirm('全データを削除しますか？この操作は元に戻せません。')) return
  await db.dbPurge()
  chrome.storage.local.clear()
  emit('close')
}
```

- [ ] **Step 4: `exportForUsp` の `ushConf` 変数を `ushConfig` にリネーム（既存の `ushConf` は変更不要、そのまま）**

- [ ] **Step 5: テストを実行**

Run: `npx vitest run tests/unit/SettingsPanel.test.ts`
Expected: PASS（`@/db` のモックを `@/db/sqlite-client` に変更する必要あり）

---

## Task 5: 未使用の Dexie ファイルを削除

**Files:**
- Delete: `src/db/index.ts`
- Delete: `src/db/cleanup.ts`
- Delete: `tests/unit/cleanup.test.ts`

- [ ] **Step 1: `src/db/index.ts` を削除**

```bash
rm src/db/index.ts
```

- [ ] **Step 2: `src/db/cleanup.ts` を削除**

```bash
rm src/db/cleanup.ts
```

- [ ] **Step 3: `tests/unit/cleanup.test.ts` を削除**

```bash
rm tests/unit/cleanup.test.ts
```

- [ ] **Step 4: `src/db/` ディレクトリの残存ファイルを確認**

```bash
ls src/db/
# 期待: index.ts (sqlite-client.ts が export) → なし、interface.ts, migration.ts, schema.ts, sqlite-client.ts
```

- [ ] **Step 5: 全テストを実行**

Run: `npx vitest run`
Expected: 37 ファイル / 274+ テスト全て PASS

---

## Task 6: SettingsPanel.test.ts のモックを更新

**Files:**
- Modify: `tests/unit/SettingsPanel.test.ts`

- [ ] **Step 1: `@/db` のモックを `@/db/sqlite-client` に変更**

既存の `vi.mock('@/db', ...)` を以下に置き換え:

```ts
vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: vi.fn(() => Promise.resolve([])),
    monitorsImport: vi.fn(() => Promise.resolve({ count: 0 })),
    dbPurge: vi.fn(() => Promise.resolve()),
  },
}))
```

- [ ] **Step 2: テスト内の `db.monitors.toArray` → `sqliteClient.monitorsGetAll`、`db.monitors.add` → `sqliteClient.monitorsImport`、`db.heartbeats.clear()` + `db.monitors.clear()` → `sqliteClient.dbPurge` に更新**

- [ ] **Step 3: テストを実行**

Run: `npx vitest run tests/unit/SettingsPanel.test.ts`
Expected: PASS

---

## Task 7: ドキュメント更新

**Files:**
- Modify: `CLAUDE.md`
- Modify: `ref/architecture.md`
- Modify: `ref/data-model.md`

- [ ] **Step 1: CLAUDE.md を更新**

SQLite Wasm 移行ロードマップの PBI-24 を完了状態に更新:

```md
| PBI-24 | ✅ 完了 | Offscreen Document + Worker + `@subframe7536/sqlite-wasm` で移行実装 |
```

「DB（現状）」セクションを更新:

```md
- **DB**: SQLite (OPFS via `@subframe7536/sqlite-wasm`) — tables: `monitors`, `heartbeats`, `maintenances` + rollup tables. Dexie は移行ソースのみ。
```

- [ ] **Step 2: ref/architecture.md を更新**

「High-Level Structure（現状: Dexie + IndexedDB）」セクションを削除し、PBI-24 版のみ残す。

Technology Stack の表から `Database（現状）` 行を削除。

- [ ] **Step 3: ref/data-model.md を確認**

既に SQLite 構成で記述されているため、更新不要。

- [ ] **Step 4: ビルドを実行してエラーがないことを確認**

Run: `npm run build`
Expected: BUILD SUCCESS

---

## Definition of Done

- [ ] `src/db/index.ts` が削除されている
- [ ] `src/db/cleanup.ts` が削除されている
- [ ] `tests/unit/cleanup.test.ts` が削除されている
- [ ] `SettingsPanel.vue` が `@/db` を import していない
- [ ] 全テスト（274+件）がグリーン
- [ ] `npm run build` が成功する
- [ ] `CLAUDE.md` が更新されている
- [ ] `ref/architecture.md` が更新されている
