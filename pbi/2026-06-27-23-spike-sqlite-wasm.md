# PBI-23: SQLite Wasm 導入スパイク（OPFS / 時系列ログ性能検証）

## ユーザーストーリー

開発者として、SQLite Wasm（OPFS バックエンド）が Chrome MV3 拡張の Service Worker 内で使用可能かを検証したい、なぜならハートビートログが数万件規模に達したときに Dexie + IndexedDB の検索・集計が遅くなるリスクを事前に評価したいからだ。

## ビジネス価値

- 移行の技術的実現可能性と制約を明確にし、PBI-24（移行実装）の着手可否と工数を確定できる
- 「やってみたら動かなかった」リスクをスパイクで吸収する

---

## スパイク調査項目

### 必須確認事項

1. **OPFS アクセス可否**
   - Chrome MV3 Service Worker から `navigator.storage.getDirectory()` が呼べるか
   - OPFS の同期 API（`FileSystemSyncAccessHandle`）は Worker スコープでのみ使用可。SW は `DedicatedWorkerGlobalScope` ではないため、非同期版（`createWritable()`）になる可能性がある
   - → `@sqlite.org/sqlite-wasm` の OPFS 非同期モードで動作するか確認

2. **パッケージサイズ / Wasm ロード**
   - `@sqlite.org/sqlite-wasm` の Wasm バイナリサイズ確認（通常 1〜2 MB）
   - Chrome 拡張の `web_accessible_resources` への Wasm ファイル登録が必要か
   - Service Worker での `WebAssembly.instantiate()` 遅延を計測

3. **SW ライフサイクルとの相性**
   - SW はアイドル時にアンロードされる。OPFS ファイルハンドルを「起動のたびに再オープン」するコストを計測
   - DB 接続を SW グローバル変数にキャッシュして再利用できるか

4. **Dashboard / Status Page からのアクセス**
   - 現在は SW・ダッシュボード・ステータスページが同一 IndexedDB を共有
   - SQLite Wasm + OPFS はページ間で共有できるか（OPFS は origin-scoped なので原理上は可能）
   - ダッシュボード側でも同じ Wasm を使う必要があるか、それとも SW→メッセージ経由でデータを取得するアーキテクチャに変更するか

5. **Dexie からのデータ移行**
   - 既存 IndexedDB データを SQLite に移行するワンタイムマイグレーション戦略
   - 移行失敗時のロールバック方針

6. **性能ベンチマーク**
   - `heartbeats` 10万件での SELECT（monitor_id + time 範囲）を Dexie vs SQLite Wasm で比較
   - INSERT/DELETE（pruneHeartbeats 相当）の速度比較

---

## BDD 受け入れシナリオ

```gherkin
Scenario: SQLite Wasm が Service Worker 内で起動できる
  Given Chrome MV3 拡張の Service Worker コンテキスト
  When  @sqlite.org/sqlite-wasm を OPFS モードで初期化する
  Then  エラーなく DB ファイルが OPFS 上に作成される

Scenario: heartbeats 10万件の範囲クエリが Dexie より高速である
  Given heartbeats テーブルに 100,000 件のダミーデータが存在する
  When  monitor_id = 1 かつ time が直近7日間の heartbeats を SELECT する
  Then  クエリが 100ms 以内に完了する
  And   Dexie での同等クエリより応答時間が短い

Scenario: SW 再起動後も OPFS のデータが保持される
  Given OPFS 上の SQLite DB に heartbeats が 1,000 件ある
  When  Service Worker がアンロードされ、再起動される
  Then  再起動後に同じ heartbeats 1,000 件を読み取れる
```

---

## 受け入れ基準

- [ ] OPFS モードの SQLite Wasm が Chrome MV3 SW で動作する（または動作しない理由が明文化される）
- [ ] heartbeats 10万件での読み取りベンチマーク結果が記録される
- [ ] ダッシュボードページからのデータアクセス方針（共有 OPFS か SW メッセージ経由か）が決定される
- [ ] 移行戦略の概要（Dexie→SQLite）が文書化される
- [ ] 調査結果を踏まえた PBI-24 の着手可否が判断される

---

## テスト戦略

スパイクのため実装テストは最小限。以下のみ作成する：

### 単体テスト（PoC レベル）
- `tests/spike/sqlite-wasm-poc.test.ts` — jsdom 環境での SQLite Wasm 初期化テスト（OPFS モックで代替）
- ベンチマークスクリプト（`tests/spike/benchmark.ts`）— 実際の Chrome 拡張で手動実行

---

## 実装アプローチ

1. `npm install @sqlite.org/sqlite-wasm` でパッケージ追加（devDependencies でも可）
2. `src/spike/sqlite-poc.ts` に最小限の初期化コードを書く
3. 拡張を `chrome://extensions/` でロードして DevTools で動作確認
4. ベンチマーク結果を本 PBI の「調査結果」セクションに追記して完了

---

## 調査結果（スパイク完了後に記入）

> 未実施

---

## 見積もり

3〜5pt（調査・PoC・文書化で 1〜2 日想定）

## 技術的考慮事項

- **OPFS 同期 API 制約**: `FileSystemSyncAccessHandle` は Dedicated Worker のみ。SW では非同期版を使う必要がある
- **Wasm バイナリ配布**: `vite.config.ts` で Wasm を `web_accessible_resources` に含める設定が必要になる可能性
- **既存 Dexie 依存**: `src/db/` 全体を置き換えるため、インターフェース設計が重要

## 実装者向け注記

### 現状コードの確認

```bash
# SQLite関連の既存コードがないか確認
grep -rn "sqlite\|wasm\|opfs" src/
# → 現状は何もないはず（Dexie のみ）
```

### 参考リンク

- [SQLite Wasm 公式](https://sqlite.org/wasm/doc/trunk/index.md)
- Chrome 拡張 + OPFS の制約: [WICG/storage-buckets](https://github.com/WICG/storage-buckets)
- `@sqlite.org/sqlite-wasm` npm: PromiserAPI（非同期）が SW と相性が良い

### 落とし穴

- `FileSystemSyncAccessHandle` は SW では使えない（Dedicated Worker のみ）
- OPFS への書き込みは origin ごとに隔離されているため、拡張ページと SW で同じファイルを共有できるが、**同時アクセス**時のロック競合に注意
- Wasm ファイルは `manifest.json` の `web_accessible_resources` に含めないとロードできない場合がある

---

## Definition of Done

- [ ] 調査結果が本 PBI に追記されている
- [ ] 「進める／見送り」の判断が明文化されている
- [ ] 進める場合は PBI-24 の受け入れ基準が更新されている
- [ ] コードレビュー完了（PoC コードがある場合）
