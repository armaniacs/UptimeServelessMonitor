# PBI-10: Keyword / JSON Query / ステータスコード指定 モニタータイプ追加

## ユーザーストーリー
**USMユーザーとして**、HTTPレスポンスのボディ内容（キーワード存在確認・JSONパス値検証）やステータスコード指定で死活監視したい、なぜなら **ステータスコード200でもサービスが正常に機能していない場合（メンテナンスページ、エラーレスポンスのJSON等）を検知できるから**

## ビジネス価値
- ステータスコードだけでは検知できない「見かけ上200だが壊れている」状態を捕捉できる
- API監視において特定フィールドの値（`{"status":"ok"}`など）を継続検証できる
- メンテナンスページ検知（キーワード存在 or 不在）の両パターンに対応できる
- Uptime Kumaと同等の監視タイプカバレッジになる

---

## BDD受け入れシナリオ

```gherkin
Scenario: Keyword監視 — キーワードが存在するとき UP
  Given "keyword" タイプのモニターが keyword="Welcome" keyword_absent=false で設定されている
  When  対象URLのレスポンスボディに "Welcome" が含まれる
  Then  heartbeat.status = 1 で記録される
  And   message に "keyword found" が含まれる

Scenario: Keyword監視 — キーワードが存在しないとき DOWN
  Given "keyword" タイプのモニターが keyword="Welcome" keyword_absent=false で設定されている
  When  対象URLのレスポンスボディに "Welcome" が含まれない
  Then  heartbeat.status = 0 で記録される
  And   message に "keyword not found" が含まれる

Scenario: Keyword監視(反転) — キーワードが存在しないとき UP（メンテナンスページ検知）
  Given "keyword" タイプのモニターが keyword="Under Maintenance" keyword_absent=true で設定されている
  When  対象URLのレスポンスボディに "Under Maintenance" が含まれない
  Then  heartbeat.status = 1 で記録される
  And   message に "keyword absent (ok)" が含まれる

Scenario: Keyword監視(反転) — キーワードが存在するとき DOWN
  Given "keyword" タイプのモニターが keyword="Under Maintenance" keyword_absent=true で設定されている
  When  対象URLのレスポンスボディに "Under Maintenance" が含まれる
  Then  heartbeat.status = 0 で記録される
  And   message に "keyword found (unexpected)" が含まれる

Scenario: JSON Query監視 — 期待値と一致するとき UP
  Given "json_query" タイプのモニターが json_path="$.status" expected_value="ok" で設定されている
  When  レスポンスJSON { "status": "ok" } を返す
  Then  heartbeat.status = 1 で記録される

Scenario: JSON Query監視 — 期待値と一致しないとき DOWN
  Given "json_query" タイプのモニターが json_path="$.status" expected_value="ok" で設定されている
  When  レスポンスJSON { "status": "error" } を返す
  Then  heartbeat.status = 0 で記録される
  And   message に実際の値が含まれる

Scenario: JSON Query監視 — パスが存在しないとき DOWN
  Given "json_query" タイプのモニターが json_path="$.data.id" で設定されている
  When  レスポンスボディが {"result": "ok"} でパスが存在しない
  Then  heartbeat.status = 0 で記録される
  And   message に "path not found" が含まれる

Scenario: レスポンスボディ取得がCORSで不可の場合
  Given opaque response になるURLを監視している
  When  response.text() が空またはエラー
  Then  heartbeat.status = 0 で記録され message に "body unreadable" が含まれる
```

---

## 受け入れ基準
- [ ] `MonitorType` に `'keyword'` / `'json_query'` が追加される
- [ ] `Monitor` インターフェースに以下が追加される
  - `keyword?: string`
  - `keyword_absent?: boolean`（デフォルト false = キーワードが存在するときUP）
  - `json_path?: string`
  - `expected_value?: string`
- [ ] `checkKeyword(url, keyword, absent, timeoutMs)` が `src/background/monitor.ts` に実装される
- [ ] `checkJsonQuery(url, jsonPath, expectedValue, timeoutMs)` が実装される
- [ ] JSONパスは `$.foo.bar` 形式のドット記法（簡易実装、配列インデックス `[0]` は任意対応）
- [ ] `background/index.ts` の type 分岐に keyword / json_query が追加される
- [ ] `AddMonitorModal.vue` でタイプ選択に keyword / json_query が追加される
- [ ] keyword 選択時に「キーワード」入力欄と「キーワードが**ない**とき正常」トグルが表示される
- [ ] json_query 選択時に「JSONパス」「期待値」入力欄が表示される
- [ ] 各タイプにツールチップ/説明文が表示される（初見ユーザー向け）
- [ ] DBスキーマを version 2 にバージョンアップしマイグレーションを実装する
- [ ] 既存の http / dns モニターは影響を受けない
- [ ] 全既存テスト（52件）が引き続きパスする

---

## テスト戦略（t_wadaスタイル）

### 単体テスト（`tests/unit/keyword-json.test.ts`）
- `checkKeyword` keyword_absent=false: キーワードあり → status=1
- `checkKeyword` keyword_absent=false: キーワードなし → status=0
- `checkKeyword` keyword_absent=true: キーワードなし → status=1（反転）
- `checkKeyword` keyword_absent=true: キーワードあり → status=0（反転）
- `checkKeyword`: fetch失敗 → status=0
- `checkKeyword`: ボディ空 → status=0, message="body unreadable"
- `checkJsonQuery`: パス一致 → status=1
- `checkJsonQuery`: 値不一致 → status=0, messageに実際の値
- `checkJsonQuery`: パス不存在 → status=0, message="path not found"
- `checkJsonQuery`: レスポンスがJSONでない → status=0
- `resolvePath` ヘルパー: `$.a.b.c`、`$.items`、ネスト、空パス

### 統合テスト（不要）
fetch は Vitest の `vi.stubGlobal('fetch', ...)` でモック。実ネットワーク不要。

### E2Eテスト（手動確認）
- keyword モニターを追加してダッシュボードでUP/DOWNを確認
- keyword_absent=true でメンテナンスページ検知を確認
- json_query モニターを追加してAPI監視の動作を確認

---

## 実装アプローチ
- **Outside-In TDD**: テストを先に書き、`checkKeyword`/`checkJsonQuery` を実装
- JSONパスは外部ライブラリ不使用。`$.a.b.c` → `['a','b','c']` に分割してネストを辿る簡易実装

---

## 見積もり
**3pt**（ロジック1日 + UI 0.5日 + DBマイグレーション 0.5日 + テスト 0.5日）

---

## 技術的考慮事項

### CORSとopaque response
- Service Workerからのfetchでも、サーバーがCORSヘッダーを返さない場合 `response.type === 'opaque'` になりボディが読めない
- `mode: 'cors'`（デフォルト）で fetch し、エラーまたは空ボディの場合は status=0, message="body unreadable" を返す
- ユーザーへの案内: 監視対象サーバーがCORSを許可していることが前提

### DBマイグレーション（重要）
- `src/db/schema.ts` の `version(1)` はそのまま残し、`version(2)` を追加
- monitors テーブルに新フィールドを追加するがIndexedDBはスキーマ変更不要（Dexieのstores定義はインデックスのみ）
- 新フィールドはすべて optional のためマイグレーション処理は最小限

```typescript
// schema.ts に追加
this.version(2).stores({
  monitors: '++id, name, type, active',
  heartbeats: '++id, monitor_id, time',
})
```

### JSONパス簡易実装
```typescript
function resolvePath(obj: unknown, path: string): unknown {
  const stripped = path.replace(/^\$\.?/, '')
  if (!stripped) return obj
  const keys = stripped.split('.')
  return keys.reduce((cur, key) =>
    cur != null && typeof cur === 'object' ? (cur as Record<string, unknown>)[key] : undefined, obj)
}
```

### keyword_absent の挙動
| keyword_absent | ボディにキーワード | status |
|---|---|---|
| false（デフォルト） | あり | 1 (UP) |
| false | なし | 0 (DOWN) |
| true | なし | 1 (UP) |
| true | あり | 0 (DOWN) |

---

## 実装者向け注記

### 現状コードの確認（着手前に必ず実行）
```bash
grep -rn "keyword\|json_query\|json_path\|checkKeyword\|checkJsonQuery\|keyword_absent" src/
# → 結果なし（未実装を確認済み）
```

### 実装手順

1. **`src/shared/types.ts`** — `MonitorType` と `Monitor` を拡張
2. **`tests/unit/keyword-json.test.ts`** — 先にテストを書く（Red）
3. **`src/background/monitor.ts`** — `checkKeyword` / `checkJsonQuery` / `resolvePath` を追加（Green）
4. **`src/background/index.ts`** — type 分岐に `'keyword'` / `'json_query'` を追加
5. **`src/db/schema.ts`** — `version(2)` を追加
6. **`src/dashboard/components/AddMonitorModal.vue`** — タイプボタン追加 + 条件付き入力欄 + 説明文

### 落とし穴
- `resolvePath` で空文字パス `$.` を渡されたとき → stripped が空になり obj をそのまま返す（安全）
- `response.text()` は成功してもCORSでボディが空になる場合がある。空文字のとき `body unreadable` として扱う
- AddMonitorModal の `submit()` で keyword/json_query の必須バリデーション追加（キーワード・パス未入力は登録不可）
- `MonitorCard.vue` の type バッジは `monitor.type.toUpperCase()` で自動対応済み（変更不要）

---

## Definition of Done
- [ ] `tests/unit/keyword-json.test.ts` の全テストがパスする
- [ ] 既存52テストが引き続きパスする
- [ ] keyword / keyword_absent / json_query モニターをダッシュボードから追加できる
- [ ] UP/DOWN が正しく記録されProbeLogに表示される
- [ ] 既存 http / dns モニターに影響なし（手動確認）
- [ ] コードレビュー・リファクタリング完了
