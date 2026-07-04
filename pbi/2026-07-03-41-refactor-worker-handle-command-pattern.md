# PBI-41: worker.ts handle() の Command パターン化 + 型安全性確保

## ユーザーストーリー

開発者として、worker.ts の handle() 関数が単一責任原則に従っているほしい。なぜなら、現在の300行・18 case のモノリスは保守性が低く、バグの温床になるから。

## ビジネス価値

- **保守性向上**: 新規 handler 追加時の変更範囲が局所化。既存コードへの影響が最小限に
- **テスト容易性**: 各 handler を独立してテスト可能
- **型安全性**: `as any` を使用しない型安全な設計。コンパイル時のエラー検出能力が向上
- **読みやすさ**: 各ドメイン（monitors/heartbeats/maintenances/db）が独立したファイルに整理

## BDD 受け入れシナリオ

```gherkin
Scenario: monitors の全件取得が正しく動作する
  Given monitors テーブルに3件のモニターが存在する
  When  "monitors.getAll" リクエストを送信する
  Then  3件のモニターが ID 昇順で返される
  And   各モニターのフィールド（name, type, url 等）が正しくマッピングされる

Scenario: 未知のリクエストタイプでエラーレスポンスが返される
  Given DB が初期化済みである
  When  "unknown.type" リクエストを送信する
  Then  { ok: false, error: "Unknown request type: unknown.type" } が返される

Scenario: db.ping は DB 初期化をバイパスして即座に応答する
  Given DB が未初期化である
  When  "db.ping" リクエストを送信する
  Then  { ok: true, data: "pong" } が即座に返される
  And   DB の初期化が行われない

Scenario: モニター削除時にハートビートも同時に削除される
  Given モニター ID:1 にハートビートが10件存在する
  When  "monitors.delete" リクエスト（id: 1）を送信する
  Then  モニター ID:1 が削除される
  And   モニター ID:1 のハートビートもすべて削除される
  And   両方の削除がアトミックに実行される

Scenario: 並行リクエストが直列化されて一貫した状態が保たれる
  Given モニターが1件存在する
  When  "db.migrate" と "monitors.getAll" を同時に送信する
  Then  getAll は中間的な空状態（DELETE と INSERT の間）を返さない
  And   少なくとも1件のモニターが返される
```

## 受け入れ基準

- [ ] `handle()` 関数が 50 行以下になる（switch case は各1行）
- [ ] 各リクエストタイプが独立した handler 関数として実装される
- [ ] `as any` を使用しない型安全な設計になる
- [ ] ルーターの switch 文で `DbRequest` の discriminant による型 narrow が機能する
- [ ] 既存の全テストが引き続きパスする
- [ ] `pbi/00-pbi-index.md` が更新されている

## テスト戦略（t_wadaスタイル）

### テストピラミッド

```
E2Eテスト（最小限）
  └─ self.onmessage ラッパーの統合テスト

統合テスト（中程度）
  └─ 各 handler の DB 操作テスト（既存テストでカバー済み）
  └─ serial() 直列化の動作確認

単体テスト（多数）
  └─ 各 handler 関数の入出力テスト（既存テストでカバー済み）
  └─ withTransaction のエラーハンドリング
  └─ rowToMonitor / rowToHeartbeat / rowToMaintenance のマッピング
```

### Outside-In アプローチ

1. 既存テストを実行し、全テストがパスすることを確認（Red の基線）
2. handler を1つずつ抽出し、各ドメインファイルに移動
3. 各移動ごとにテストを実行（Green を維持）
4. 全 handler の移動完了後、リファクタリング

### 既存テストとの関係

`tests/unit/offscreen-worker.test.ts` は `handle()` と `resetWorkerDb()` を worker.ts から直接 import している。Command パターン化後も import パスは不変のため、既存テストはそのままパスする。ただし実装後にテスト実行で確認が必要。

## 実装アプローチ

### ルーター設計: switch ディスパッチ（型安全）

深掘りセッションの結果、動的ルックアップ（`handlers[req.type]`）ではなく switch ディスパッチを採用。TypeScript の型システムが switch 文内で `DbRequest` の discriminant を正しく narrow するため、handler に `req` を安全に渡せる。

```typescript
// worker.ts の handle()
export async function handle(req: DbRequest): Promise<DbResponse> {
  if (req.type === 'db.ping') return { ok: true, data: 'pong' }

  const db = await getDb()

  try {
    switch (req.type) {
      case 'monitors.getAll':
        return monitorsGetAll(req, db)  // req が { type: 'monitors.getAll' } に narrow
      case 'monitors.add':
        return monitorsAdd(req, db)     // req が { type: 'monitors.add'; payload: ... } に narrow
      // ... 全 case
      default:
        return { ok: false, error: `Unknown request type: ${(req as { type: string }).type}` }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
```

### 型安全性の制約

- `as any` は一切使用しない
- `unknown` 型を使用し、利用する前に型を確定させる
- Type Guard（typeof/instanceof）を活用する
- ジェネリクスで多態性を表現する

### ファイル構成

```
src/offscreen/
├── handlers/
│   ├── types.ts              # Handler 型定義（SQLiteDB, Handler）
│   ├── utils.ts              # 共有ユーティリティ（rowToMonitor, withTransaction 等）
│   ├── monitors.ts           # monitors ドメイン（6 handler）
│   ├── heartbeats.ts         # heartbeats ドメイン（5 handler）
│   ├── maintenances.ts       # maintenances ドメイン（4 handler）
│   └── db.ts                 # db 操作（3 handler）
├── worker.ts                 # ルーター（switch文）+ DB 初期化 + 直列化
├── main.ts                   # 変更なし
├── protocol.ts               # 変更なし
└── index.html                # 変更なし
```

## 見積もり

⭐⭐⭐（大、2日以上）

## 技術的考慮事項

- **依存関係**: なし（既存コードのリファクタリングのみ）
- **Vite ビルド**: `@` alias は offscreen 内で既に使用済み。handlers/ 内でも正しく解決される
- **テスト環境**: Vitest + jsdom + useMemoryStorage（in-memory SQLite）
- **型安全性**: ルーターの switch で型を narrow。handler 内で `req` を安全に使用可能

## 実装者向け注記

### 現状コードの確認

```bash
# handler 抽出対象の case 数を確認
grep -n "case '" src/offscreen/worker.ts | wc -l

# 既存テストの実行
npm test

# worker.ts の行数を確認
wc -l src/offscreen/worker.ts
```

### 実装手順

1. `src/offscreen/handlers/types.ts` を作成（Handler 型定義）
2. `src/offscreen/handlers/utils.ts` を作成（共有ユーティリティを worker.ts から移動）
3. `src/offscreen/handlers/monitors.ts` を作成（6 handler を抽出）
4. `src/offscreen/handlers/heartbeats.ts` を作成（5 handler を抽出）
5. `src/offscreen/handlers/maintenances.ts` を作成（4 handler を抽出）
6. `src/offscreen/handlers/db.ts` を作成（3 handler を抽出）
7. `worker.ts` を更新（switch 内のロジックを handler 呼び出しに置き換え）
8. テストを実行し、全テストがパスすることを確認
9. `pbi/00-pbi-index.md` を更新

### 落とし穴

- `withTransaction` 内のエラーが直列化キューに影響する可能性あり。serial() の動作を丁寧に確認
- `rowToMonitor` 等のマッピング関数を移動する際、import パスを正しく更新する
- `maintenance.ts` の `maintenancesUpdate` ハンドラで `payload` を `mn` に代入するのを忘れない
- `db.ts` の `dbMigrate` で `Maintenance` 型を import するのを忘れない

## Definition of Done

- [ ] 全 BDD シナリオが自動テストとして実装されパスする
- [ ] 既存の全テストが引き続きパスする
- [ ] `as any` を使用しない型安全なコードである
- [ ] `handle()` 関数が 50 行以下である
- [ ] 各 handler が独立したドメインファイルに実装されている
- [ ] コードレビュー完了
- [ ] `pbi/00-pbi-index.md` が更新されている
