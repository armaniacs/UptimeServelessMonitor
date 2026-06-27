# PBI-24: SQLite Wasm への DB 移行（Dexie + IndexedDB 置き換え）

> **前提**: PBI-23（スパイク）で「進める」判断が下された場合に着手する。

## ユーザーストーリー

USM ユーザーとして、数万件規模のハートビートログでも統計表示・グラフ描画が快適に動いてほしい、なぜなら監視モニター数が増えると IndexedDB での時系列集計が遅くなるからだ。

## ビジネス価値

- heartbeats 10万件規模でも集計クエリが 100ms 以内に完了する
- SQL によるクエリ記述で、将来の集計・フィルタ機能追加コストが下がる
- 既存ユーザーのデータが自動的に SQLite へ移行される（ロスなし）

---

## BDD 受け入れシナリオ

```gherkin
Scenario: 初回起動時に SQLite DB が自動作成される
  Given SQLite DB ファイルが OPFS に存在しない
  When  Chrome 拡張が起動する
  Then  OPFS に UptimeServerlessMonitor.sqlite が作成される
  And   monitors / heartbeats / maintenances テーブルが存在する

Scenario: 既存 IndexedDB データが SQLite へ移行される
  Given Dexie に monitors 5件・heartbeats 10,000 件が存在する
  When  拡張が初めて SQLite 対応版に更新されて起動する
  Then  SQLite の monitors に同じ 5件が存在する
  And   SQLite の heartbeats に同じ 10,000 件が存在する
  And   移行後に Dexie のデータは削除される

Scenario: 移行失敗時にロールバックされ Dexie で動作し続ける
  Given 移行中に OPFS への書き込みエラーが発生する
  When  拡張が起動して移行を試みる
  Then  Dexie のデータは保持されたまま
  And   エラーがコンソールに記録される
  And   拡張は Dexie モードで引き続き動作する

Scenario: heartbeats 10万件での統計集計が高速に動作する
  Given heartbeats テーブルに 100,000 件のデータがある
  When  30日間の稼働率・平均 ping を計算する
  Then  計算が 100ms 以内に完了する
```

---

## 受け入れ基準

- [ ] Service Worker で SQLite Wasm（OPFS バックエンド）が初期化できる
- [ ] `src/db/` の公開インターフェース（`db.monitors`, `db.heartbeats`, `db.maintenances`）が維持され、呼び出し元のコード変更が最小限になる
- [ ] Dexie → SQLite へのワンタイムマイグレーションが自動実行される
- [ ] 移行失敗時は Dexie にフォールバックし、データを失わない
- [ ] heartbeats 10万件での統計集計が 100ms 以内（PBI-23 ベンチマーク結果を基準とする）
- [ ] 既存の全テストがグリーンを維持する（インターフェース互換）
- [ ] `pruneHeartbeats` 相当の保持ポリシーが SQLite でも動作する

---

## テスト戦略（t_wada スタイル）

### E2E テスト
- Chrome 拡張を実際にロードし、monitor 追加 → heartbeat 記録 → 統計表示の一連フローが動作することを確認（手動 or Playwright）

### 統合テスト
- `tests/integration/sqlite-db.test.ts` — fake OPFS（または jsdom の OPFS ポリフィル）での CRUD 操作
- `tests/integration/migration.test.ts` — fake-indexeddb から fake OPFS への移行フロー

### 単体テスト
- `tests/unit/sqlite-schema.test.ts` — テーブル作成・インデックス確認
- `tests/unit/sqlite-cleanup.test.ts` — pruneHeartbeats 相当の SQL DELETE ロジック
- `tests/unit/migration-logic.test.ts` — 移行ロジック（エラー時ロールバック含む）

---

## 実装アプローチ（Outside-In）

1. **Red**: `tests/integration/sqlite-db.test.ts` を書き、失敗を確認
2. **Green**: `src/db/sqlite.ts`（SQLite 実装）を書いてテストを通す
3. **Refactor**: `src/db/index.ts` のインターフェースを維持しつつ実装を差し替え
4. 移行ロジック（`src/db/migration.ts`）を同様に TDD で実装
5. 全既存テストがグリーンであることを確認

---

## 実装設計（方針）

### DB レイヤー構成

```
src/db/
├── index.ts          # 公開インターフェース（呼び出し元は変更不要）
├── schema.ts         # 既存 Dexie スキーマ（移行後は削除またはレガシー用に保持）
├── sqlite.ts         # SQLite Wasm 実装（NEW）
├── migration.ts      # Dexie → SQLite ワンタイム移行（NEW）
└── cleanup.ts        # pruneHeartbeats（SQL 版に書き換え）
```

### インターフェース維持戦略

`src/db/index.ts` は現在 `UsmDatabase` インスタンスをエクスポートしている。
SQLite 移行後も `db.monitors.filter(...)`, `db.heartbeats.where(...)` 相当の API を提供するラッパーを実装するか、呼び出し元を `db.getMonitors()` / `db.addHeartbeat()` 形式に変更するかを PBI-23 の調査結果を踏まえて決定する。

### マイグレーションフロー

```
SW 起動
  └─ OPFS に SQLite DB が存在するか？
      ├─ Yes → SQLite モードで起動
      └─ No  → Dexie にデータが存在するか？
                  ├─ Yes → 移行実行 → 成功したら SQLite モードへ
                  │                  → 失敗したら Dexie モードで継続
                  └─ No  → 新規 SQLite DB を作成
```

---

## 見積もり

13〜21pt（スパイク結果次第で変動。大きい場合は分割を検討）

## 技術的考慮事項

- **依存**: PBI-23 の完了・判断が前提
- **Wasm バンドルサイズ**: `vite.config.ts` と `manifest.json` の `web_accessible_resources` 更新が必要
- **OPFS の同時アクセス**: ダッシュボードページと SW が同時に SQLite を読み書きする場合のロック戦略
- **テスト環境**: `fake-indexeddb` の代わりに OPFS のモックが必要（`vitest` の jsdom は OPFS 非対応のため、`memfs` や `@sqlite.org/sqlite-wasm` の in-memory モードで代替）

## 実装者向け注記

### 現状コードの確認

```bash
# Dexie 依存箇所を全列挙（これを SQLite ラッパーに置き換える）
grep -rn "from '@/db'" src/
grep -rn "from 'dexie'" src/
```

### 落とし穴

- `@sqlite.org/sqlite-wasm` の `PromiserAPI` は非同期だが、呼び出し方が Dexie と大きく異なる。インターフェースラッパーでギャップを吸収すること
- OPFS は Extension の origin に紐づく。拡張のアップデート時に origin が変わらないことを確認
- SW がアンロードされても OPFS ファイルは保持されるが、DB 接続オブジェクトは破棄される。再接続コストを SW 起動時に計測すること

---

## Definition of Done

- [ ] 全 BDD シナリオが自動テストとして実装されパスする
- [ ] 既存テスト（PBI-01〜22 相当）が全てグリーン
- [ ] heartbeats 10万件でのベンチマーク結果が受け入れ基準を満たす
- [ ] Dexie → SQLite 移行がエラーなく完了する（手動確認）
- [ ] 移行失敗ケースのロールバックが動作する（テストで確認）
- [ ] コードレビュー完了
- [ ] `ref/data-model.md` が SQLite スキーマ情報で更新されている
