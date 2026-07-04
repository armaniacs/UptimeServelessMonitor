# PBI-24: SQLite Wasm への DB 移行（Offscreen Document + Worker + OPFS）

> **前提**: PBI-23（スパイク）完了済み。実機検証で SW での OPFS は不可と判明。Offscreen Document + Worker + `@subframe7536/sqlite-wasm` 方式で実装する。

## ユーザーストーリー

USM ユーザーとして、数万件規模のハートビートログでも統計表示・グラフ描画が快適に動いてほしい、なぜなら監視モニター数が増えると IndexedDB での時系列集計が遅くなるからだ。

## ビジネス価値

- heartbeats 10万件規模でも集計クエリが 100ms 以内に完了する
- SQL によるクエリ記述で、将来の集計・フィルタ機能追加コストが下がる
- 既存ユーザーのデータが自動的に SQLite へ移行される（ロスなし）

---

## アーキテクチャ（PBI-23 実機検証結果に基づく）

```
Service Worker
    ↓ chrome.runtime.sendMessage / postMessage
Offscreen Document（chrome.offscreen API, Chrome 109+）
    ↓ new Worker()
    Worker（Dedicated Worker: createSyncAccessHandle が使える）
        @subframe7536/sqlite-wasm + OPFSCoopSyncVFS（useOpfsStorage）
        ↓
        OPFS（永続 SQLite DB: usm.sqlite）
```

**ダッシュボード / ステータスページのデータ取得**: SW 経由（chrome.runtime.sendMessage）で Offscreen に委譲。Dexie への直接アクセスは廃止。

**制約**: Chrome 109+（Offscreen Document API）必須。Firefox / Safari 非対応。

---

## BDD 受け入れシナリオ

```gherkin
Scenario: Offscreen Document 内で SQLite DB が自動作成される
  Given Offscreen Document が起動していない
  When  Chrome 拡張が起動する（または SW が最初の監視サイクルを開始する）
  Then  chrome.offscreen.createDocument() が呼ばれ Offscreen が生成される
  And   OPFS 上に usm.sqlite が作成される
  And   monitors / heartbeats / maintenances テーブルが存在する

Scenario: 既存 IndexedDB データが SQLite へ移行される
  Given Dexie に monitors 5件・heartbeats 10,000 件が存在する
  When  拡張が初めて SQLite 対応版に更新されて起動する
  Then  SQLite の monitors に同じ 5件が存在する
  And   SQLite の heartbeats に同じ 10,000 件が存在する
  And   全テーブルの移行が1トランザクション内で完了する（原子性保証）
  And   移行完了フラグが chrome.storage.local に保存される

Scenario: 移行失敗時にロールバックされ Dexie で動作し続ける
  Given 移行中に OPFS への書き込みエラーが発生する
  When  拡張が起動して移行を試みる
  Then  SQLite トランザクションがロールバックされる
  And   Dexie のデータは保持されたまま
  And   拡張は Dexie モードで引き続き動作する

Scenario: SW からのデータ取得が Offscreen 経由で動作する
  Given SQLite 移行完了済みで Offscreen が起動している
  When  SW が heartbeats 一覧を取得しようとする
  Then  SW → Offscreen → Worker → SQLite の経路でデータが返却される
  And   Dexie への直接アクセスは発生しない

Scenario: heartbeats 10万件での統計集計が高速に動作する
  Given heartbeats テーブルに 100,000 件のデータがある
  When  30日間の稼働率・平均 ping を計算する
  Then  計算が 100ms 以内に完了する
```

---

## 受け入れ基準

- [ ] Offscreen Document（Chrome 109+）内で `@subframe7536/sqlite-wasm` + `useOpfsStorage` が初期化できる
- [ ] SW → Offscreen → Worker → SQLite の経路でデータ CRUD が動作する
- [ ] Dexie → SQLite へのワンタイムマイグレーションが全テーブル原子的に完了する
- [ ] 移行失敗時は Dexie にフォールバックし、データを失わない
- [ ] heartbeats 10万件での統計集計が 100ms 以内
- [ ] 90日保持・100k件上限の pruneHeartbeats 相当ロジックが SQL で動作する
- [ ] 既存の全テスト（128件）がグリーンを維持する
- [ ] `manifest.json` に `"minimum_chrome_version": "109"` と `"offscreen"` パーミッションが追加されている

---

## テスト戦略（t_wada スタイル）

### E2E テスト
- Chrome 拡張実機で monitor 追加 → heartbeat 記録 → 統計表示の一連フローが動作（手動 / Playwright）
- SW 再起動後も OPFS データが保持されることを確認

### 統合テスト
- `tests/integration/offscreen-bridge.test.ts` — SW↔Offscreen のメッセージパッシング
- `tests/integration/migration.test.ts` — fake-indexeddb から fake OPFS への移行フロー（原子性・ロールバック）

### 単体テスト
- `tests/unit/sqlite-schema.test.ts` — テーブル作成・インデックス確認
- `tests/unit/sqlite-cleanup.test.ts` — pruneHeartbeats の SQL 実装（90日 DELETE + 100k件超過 DELETE）
- `tests/unit/migration-logic.test.ts` — 移行ロジック（エラー時ロールバック含む）
- `tests/unit/offscreen-message-protocol.test.ts` — メッセージスキーマの型安全性

---

## 実装設計

### ディレクトリ構成（新規追加）

```
src/
├── offscreen/
│   ├── index.html          # Offscreen Document HTML
│   ├── main.ts             # Offscreen エントリポイント
│   ├── worker.ts           # Dedicated Worker（SQLite + OPFS 操作）
│   └── protocol.ts         # SW↔Offscreen メッセージスキーマ（TypeScript型定義）
├── db/
│   ├── index.ts            # DbInterface を export（Dexie / SQLite 切り替え可能）
│   ├── interface.ts        # DbInterface 型定義（NEW: 先制定義）
│   ├── dexie.ts            # 既存 Dexie 実装（改名）
│   ├── sqlite-client.ts    # SQLite 実装（Offscreen へ委譲）
│   ├── migration.ts        # Dexie → SQLite ワンタイム移行
│   └── cleanup.ts          # pruneHeartbeats（SQL 版）
```

### メッセージプロトコル（src/offscreen/protocol.ts）

```ts
type DbRequest =
  | { type: 'monitors.getAll' }
  | { type: 'heartbeats.add'; payload: Heartbeat }
  | { type: 'heartbeats.query'; monitor_id: number; since: number }
  | { type: 'maintenances.getAll' }

type DbResponse<T> = { ok: true; data: T } | { ok: false; error: string }
```

### マイグレーションフロー

```
SW 起動
  └─ chrome.storage.local に migration_v1_done フラグがあるか？
      ├─ Yes → SQLite モードで起動（Offscreen 経由）
      └─ No  → Dexie にデータが存在するか？
                  ├─ Yes → 移行実行（全テーブルを1トランザクションで）
                  │        → 成功: フラグ保存、SQLite モード
                  │        → 失敗: Dexie モードで継続（フラグ保存しない）
                  └─ No  → 新規 SQLite DB 作成

```

### pruneHeartbeats の SQL 実装

```sql
-- 90日保持
DELETE FROM heartbeats WHERE time < ?;  -- cutoff = now - 90days

-- 100k件上限（monitor_idごと）
DELETE FROM heartbeats
  WHERE id IN (
    SELECT id FROM heartbeats
    WHERE monitor_id = ?
    ORDER BY time ASC
    LIMIT MAX(0, (SELECT COUNT(*) FROM heartbeats WHERE monitor_id = ?) - 100000)
  );
```

---

## 見積もり

21pt（Offscreen + Worker + マイグレーション + 全テスト）

## 技術的考慮事項

- **依存**: PBI-23 完了済み
- **新パッケージ**: `@subframe7536/sqlite-wasm`（`@sqlite.org/sqlite-wasm` は削除）
- **Chrome 制約**: Offscreen Document は Chrome 109+。`manifest.json` に `"minimum_chrome_version": "109"` 必須
- **OPFS 競合**: Offscreen + Worker が唯一の書き込み者。ダッシュボードは直接アクセス不可
- **テスト環境**: Worker / OPFS は jsdom 非対応。統合テストは `fake-indexeddb` + in-memory SQLite で代替

## 実装者向け注記

### 現状コードの確認

```bash
# Dexie 依存箇所（これを DbInterface に置き換える）
grep -rn "from '@/db'" src/
grep -rn "from 'dexie'" src/

# spike コードの残存確認（PBI-24 完了時に削除）
grep -rn "spike" src/
```

### 参考実装

yasumaroリポジトリの以下を参照:
- `src/offscreen/sqliteEngine.ts` — `@subframe7536/sqlite-wasm` ラッパー
- `src/offscreen/opfsWorker.ts` — Dedicated Worker 実装パターン
- `entrypoints/offscreen.html` — Offscreen Document HTML

### 落とし穴

- `@subframe7536/sqlite-wasm` の `useOpfsStorage` は Worker 内で呼ぶこと（Offscreen のメインスレッドでは不可）
- Offscreen Document は `chrome.offscreen` パーミッションが必要（`manifest.json` に追加）
- SW がアンロードされても Offscreen Document は存在し続ける可能性がある。再起動時に既存 Offscreen の有無を確認してから `createDocument` を呼ぶ
- マイグレーション中に新しい heartbeat が記録される場合: マイグレーション開始前に一時的に監視サイクルを停止するか、移行後の重複を `INSERT OR IGNORE` で排除する

---

## Definition of Done

- [ ] 全 BDD シナリオが自動テストとして実装されパスする
- [ ] 既存テスト 128 件が全てグリーン
- [ ] heartbeats 10万件でのベンチマーク結果が受け入れ基準を満たす
- [ ] Dexie → SQLite 移行が原子的に完了する（全テーブルまたはロールバック）
- [ ] 移行失敗ケースのロールバックが動作する（テストで確認）
- [ ] `@sqlite.org/sqlite-wasm` が `package.json` から削除されている
- [ ] spike コード（`src/spike/`、`tests/spike/`、spike-sqlite ハンドラ）が削除されている
- [ ] コードレビュー完了
- [ ] `ref/architecture.md`・`ref/data-model.md`・`CLAUDE.md` が新アーキテクチャで更新されている
