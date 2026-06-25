# PBI-14: モニター編集UI

## ユーザーストーリー
**USMユーザーとして**、登録済みのモニターの設定（名前・URL・間隔等）を後から変更したい、なぜなら **URLの変更やチェック間隔の調整のためにモニターを削除・再登録する手間を省けるから**

## ビジネス価値
- モニター設定変更のUXが格段に改善される
- 削除・再登録では蓄積されたheartbeatデータが失われるが、編集なら保持できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: モニターの表示名を変更する
  Given www.araki.net モニターが登録されている
  When  ユーザーが編集ボタンを押して表示名を "本番サーバー" に変更し保存する
  Then  モニターカードに "本番サーバー" と表示される
  And   heartbeat データは消えない

Scenario: モニターのURL・間隔を変更する
  Given あるモニターが 60秒間隔で設定されている
  When  ユーザーが間隔を 120秒に変更して保存する
  Then  次のチェックから 120秒間隔で実行される

Scenario: 編集をキャンセルすると変更が破棄される
  Given 編集モーダルを開いている
  When  ユーザーがキャンセルを押す
  Then  モニターの設定は変更前のまま
```

---

## 受け入れ基準
- [ ] `MonitorCard.vue` に「編集」ボタン（鉛筆アイコン）が追加される
- [ ] 編集ボタン押下で `EditMonitorModal.vue` が開く
- [ ] EditMonitorModal は AddMonitorModal と同じフォームフィールドを持ち、既存値がプリセットされる
- [ ] 保存時に `useMonitors().updateMonitor(id, changes)` が呼ばれる（既に実装済み）
- [ ] 保存後に即時チェック（`run-now`メッセージ）を送信する
- [ ] heartbeat データは編集によって削除されない
- [ ] モニタータイプの変更も可能（http → keyword 等）

## テスト戦略
### 単体テスト
- `updateMonitor` は既に `useMonitors.ts` に実装済みのため、UI統合のみ確認

## 技術的考慮事項
- `AddMonitorModal.vue` を props で初期値を受け取れるよう拡張するか、別コンポーネントとして作成するか選択する
- 推奨: `MonitorFormModal.vue` として共通化し、`mode: 'add' | 'edit'` prop で切り替える
- タイプを変更した場合、旧タイプ固有フィールド（keyword等）はDBに残るが無視される（問題なし）

## 実装手順
1. `AddMonitorModal.vue` を `MonitorFormModal.vue` にリネーム・リファクタリング（初期値 props 追加）
2. `MonitorCard.vue` に編集ボタン追加（`@edit` emit）
3. `MonitorList.vue` で `editingMonitor` state 管理 + `MonitorFormModal` を edit モードで表示
4. `useMonitors.ts` の `updateMonitor` を呼び出し

## Definition of Done
- [ ] 既存テスト全パス
- [ ] 編集モーダルが開き、既存値がプリセットされる
- [ ] 保存後にモニターカードが更新される
- [ ] heartbeatデータが保持されていることを確認
