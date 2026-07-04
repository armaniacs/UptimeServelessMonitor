# PBI-29: Push Heartbeat セキュリティ多層防御

> **背景**: check-0_5_0 レビュー（Red Team Leader, Blue Team Leader）で High 指摘。`plans/dig-findings.md` の深掘りでリリースブロッカーと判定。

## ユーザーストーリー

USM ユーザーとして、Push 型モニター（Dead Man's Switch）のトークンが万一漏洩しても実際のダウンを偽装されたくない、なぜなら Push 監視の信頼性が損なわれると「本当は落ちているサービスが動いている」と誤認し障害対応が遅れるからだ。

## ビジネス価値

- トークン漏洩（エクスポート共有・DevTools・ソーシャルエンジニアリング等）が発生しても、攻撃者が偽の heartbeat を送り続けて DOWN 検知を回避することを防ぐ
- Dead Man's Switch というモニタータイプの根本的な信頼性を担保する

---

## 脅威モデル（dig-findings.md より）

1. トークン漏洩経路: エクスポートファイル共有、DevTools、設定共有、ソーシャルエンジニアリング
2. 攻撃影響: 攻撃者が偽 heartbeat を送信し続けることで、実際にはダウンしているサービスを UP に見せかけられる
3. `externally_connectable: <all_urls>` により全ウェブページが `chrome.runtime.sendMessage` 経由で送信可能（[[project-externally-connectable]] の通り、この設定自体は Push 機能に必要な意図的な設計であり変更しない）

## BDD 受け入れシナリオ

```gherkin
Scenario: 不正なトークンでの push heartbeat は同一のレスポンスで拒否される
  Given Push モニターのトークンが "valid-token-abc" である
  When  外部ページが "invalid-token-xyz" で push heartbeat を送信する
  Then  レスポンスは有効トークン不一致時と同じ形状・タイミングで返る
  And   トークンの存在有無が判別できない

Scenario: 同一送信元からの短時間大量リクエストはレート制限される
  Given Push モニターのトークンが有効である
  When  同一トークンから 10 秒以内に 20 回の heartbeat が送信される
  Then  一定回数を超えたリクエストは拒否される
  And   モニター本来の heartbeat 記録には影響しない

Scenario: 正規のトークンによる push heartbeat は引き続き成功する
  Given Push モニターのトークンが有効である
  When  そのトークンで push heartbeat を送信する
  Then  heartbeat が記録される
  And   モニターのステータスが UP になる
```

## 受け入れ基準

- [x] トークン不一致時のレスポンスが、成功時と区別不能な形状・タイミングになる
- [x] 同一トークン（または送信元）からの短時間大量リクエストがレート制限される
- [x] レート制限のパラメータ（時間窓・回数上限）が設定可能または妥当なデフォルト値を持つ
- [x] 既存の正規 push heartbeat フローが後方互換に動作する

## テスト戦略（t_wadaスタイル）

### 統合テスト
- `chrome.runtime.onMessageExternal` 経由の push heartbeat フロー（正規トークン・不正トークン・レート制限超過）

### 単体テスト
- レート制限ロジック（時間窓境界、複数トークン間の独立性）
- トークン照合ロジック（tim­ing-safe 比較）

## 実装アプローチ

- **Outside-In**: 統合テスト（onMessageExternal ハンドラ）から開始し、失敗を確認してから実装
- レート制限は `src/background/push.ts` 内にインメモリ実装（SW の短命性を考慮し `chrome.storage.session` での永続化も検討）

## 見積もり

⭐⭐（中〜大、1〜1.5日）

## 技術的考慮事項

- 依存関係: なし
- 非機能要件: SW は非アクティブ時にアンロードされるため、レート制限状態は `chrome.storage.session` に保存し再起動後も有効に保つ
- タイミングセーフ比較には単純な `===` ではなくトークン長を揃えた定数時間比較を検討（ブラウザ拡張の脅威モデルとしては過剰な可能性もあるため、まずは形状統一を優先）

## 実装者向け注記

### 現状コードの確認

```bash
grep -n "onMessageExternal" -A 10 src/background/index.ts
grep -n "handlePushHeartbeat" src/background/push.ts
```

現状 `src/background/index.ts:70-77` はトークン一致のみで判定し、レート制限や送信元検証は一切ない。

### 実装手順

1. `src/background/push.ts` にレート制限用のインメモリ（or `chrome.storage.session`）カウンタを追加
2. `handlePushHeartbeat` 呼び出し前にレート制限チェックを挿入
3. `onMessageExternal` のレスポンスを成功・失敗で形状統一（例: 常に `{ ok: true }` を返し、内部ログのみで判別）
4. テスト追加

### 落とし穴

- レスポンスを完全に同一にすると正規ユーザーが自分のトークン設定ミスに気づけなくなる。ダッシュボード側の設定画面では明示的にエラーを出すなど、外部向けレスポンスと内部UXを分離する
- レート制限を `chrome.storage.session` に置く場合、書き込み頻度が高くなりすぎないよう注意（インメモリ + 定期フラッシュも選択肢）

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 既存の push monitor テストが引き続きパスする
- [x] コードレビュー完了
- [x] `pbi/00-pbi-index.md` 更新済み
