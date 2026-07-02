# PBI-34: Offscreen Document 回復機構（ping ハートビート + 強制再作成）

> **背景**: check-0_5_0 レビュー（System Architect, Legacy Bridge Architect）で High 指摘。`plans/dig-findings.md` の深掘りで「低頻度×高インパクト」と判定、v1.0 に含める決定。

## ユーザーストーリー

USM ユーザーとして、Offscreen Document 内の Worker がクラッシュしても監視が自動的に回復してほしい、なぜなら現状 `chrome.offscreen.hasDocument()` は Worker クラッシュ後も true を返し続け、全 DB 操作がタイムアウトし続けて監視が完全停止するからだ。

## ビジネス価値

- 低頻度だが発生時の影響が全DB操作停止という高インパクトな障害から自動回復できる
- ユーザーが拡張機能を手動で再起動（Chrome再起動等）しなくても監視が継続する

---

## 技術的背景（dig-findings.md より）

- 全 DB 操作は単一の Offscreen Document 内の Dedicated Worker に依存
- Worker がクラッシュしても `chrome.offscreen.hasDocument()` は `true` を返すため、SW は Offscreen が生きていると誤認し再作成しない
- 既存の `sendToOffscreen` リトライ（`src/db/sqlite-client.ts`）が一定程度カバーしているが、Worker 自体が死んでいる場合は再作成しない限り回復しない

## BDD 受け入れシナリオ

```gherkin
Scenario: Offscreen Document が正常な場合は ping に応答する
  Given Offscreen Document と Worker が正常に起動している
  When  SW が db.ping リクエストを送信する
  Then  Offscreen から pong レスポンスが一定時間内に返る

Scenario: Worker がクラッシュしている場合 ping がタイムアウトし Offscreen が再作成される
  Given Offscreen Document は存在するが内部 Worker がクラッシュしている
  When  SW が db.ping リクエストを送信しタイムアウトする
  Then  SW は chrome.offscreen.closeDocument() で既存 Offscreen を破棄する
  And   chrome.offscreen.createDocument() で新規 Offscreen を作成する
  And   後続の DB 操作が新しい Offscreen 経由で成功する

Scenario: 監視サイクル開始時に ping 確認が行われる
  Given chrome.alarms により runMonitoringCycle が起動する
  When  監視サイクルの冒頭処理が実行される
  Then  db.ping による生存確認が行われてから heartbeat 記録処理に進む
```

## 受け入れ基準

- [ ] `db.ping` メッセージタイプが SW ↔ Offscreen ↔ Worker 間のプロトコルに追加されている（`src/offscreen/protocol.ts`）
- [ ] ping がタイムアウトした場合、既存 Offscreen Document を `closeDocument()` してから再作成する
- [ ] `runMonitoringCycle` 冒頭で ping 確認が行われる
- [ ] ping のタイムアウト値が妥当な範囲で設定されている（dig-findings.md 未解決の疑問3: 具体的な間隔・タイムアウト値は実装時に決定）
- [ ] 既存の `sendToOffscreen` リトライ機構と併用し、二重に保護される

## テスト戦略（t_wadaスタイル）

### 統合テスト
- ping 成功時に通常フローが継続すること
- ping タイムアウト時に Offscreen 再作成が行われ、後続操作が成功すること

### 単体テスト
- ping タイムアウト判定ロジック（境界値）
- Offscreen 再作成のリトライ回数上限（無限ループ防止）

## 実装アプローチ

- **Outside-In**: `runMonitoringCycle` の統合テストから開始し、Worker クラッシュをモックしてタイムアウト・再作成フローを検証
- 既存の `sendToOffscreen`（`src/db/sqlite-client.ts`）にタイムアウト＋リトライロジックがあるため、それを拡張する形で実装する

## 見積もり

⭐⭐（中、1日）

## 技術的考慮事項

- 依存関係: なし
- 非機能要件: ping 頻度を上げすぎると SW のパフォーマンスに影響する可能性があるため、監視サイクル開始時（1分間隔）に限定するのが妥当
- 再作成の無限ループを防ぐため、一定回数失敗したら諦めてエラーログを残す上限を設ける

## 実装者向け注記

### 現状コードの確認

```bash
cat src/db/sqlite-client.ts  # 現状のリトライ機構を確認
cat src/offscreen/protocol.ts  # メッセージプロトコルの型定義を確認
grep -n "hasDocument\|createDocument\|closeDocument" src/db/sqlite-client.ts
```

### 実装手順

1. `src/offscreen/protocol.ts` に `{ type: 'ping' }` / `{ type: 'pong' }` メッセージ型を追加
2. `src/offscreen/worker.ts` または `src/offscreen/main.ts` に ping ハンドラを追加（Worker が生きていれば即座に pong を返す）
3. `src/db/sqlite-client.ts` に `pingOffscreen(timeoutMs)` 関数を追加。タイムアウト時は `closeDocument()` → `createDocument()` を実行
4. `runMonitoringCycle`（`src/background/index.ts`）冒頭で ping 確認を呼び出す
5. テスト追加（Worker クラッシュのモック方法を検討: メッセージ応答を意図的に返さないモックなど）

### 落とし穴

- `chrome.offscreen.closeDocument()` は Offscreen 側の未完了処理を強制終了させる可能性があるため、DB書き込み中の破棄はデータ不整合リスクがある。ping は書き込み処理と競合しないタイミング（サイクル開始時）に限定する
- テストでは実際の `chrome.offscreen` API はモック化されているため、Worker クラッシュのシミュレーションは「pingへの応答を意図的に返さない」形で表現する

## Definition of Done

- [ ] 全BDDシナリオが自動テストとして実装されパスする
- [ ] Worker クラッシュシミュレーションのテストがパスする
- [ ] `pbi/00-pbi-index.md` 更新済み
