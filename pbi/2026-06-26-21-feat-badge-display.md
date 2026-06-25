# PBI-21: 拡張アイコンバッジ表示

## ユーザーストーリー
**USMユーザーとして**、ブラウザのツールバーにある拡張アイコンを見るだけでDOWN中のモニター数を把握したい、なぜなら **ダッシュボードを開かなくても異常を即座に気づけるから**

## ビジネス価値
- 常にブラウザを使っているユーザーが監視状態をゼロコストで把握できる
- アイコン色の変化で正常/異常を視覚的に区別できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: 全モニターが UP のときバッジなし・アイコン緑
  Given 全モニターの最新ステータスが UP
  When  監視サイクルが完了する
  Then  拡張アイコンのバッジが消える
  And   アイコンが通常の緑色のまま

Scenario: 1件以上 DOWN のときバッジに件数・アイコン赤
  Given 2件のモニターが DOWN
  When  監視サイクルが完了する
  Then  拡張アイコンのバッジに "2" が表示される
  And   バッジの背景色が赤になる

Scenario: DOWN が回復したときバッジが消える
  Given バッジに "1" が表示されている
  When  DOWN だったモニターが UP に回復する
  Then  次の監視サイクル後にバッジが消える
```

---

## 受け入れ基準
- [ ] 監視サイクル完了後に `chrome.action.setBadgeText` でDOWN件数を設定する
- [ ] DOWN件数が 0 のときは `chrome.action.setBadgeText({ text: '' })` でバッジを消す
- [ ] DOWN件数が 1以上のとき `chrome.action.setBadgeBackgroundColor({ color: '#ef4444' })` で赤バッジ
- [ ] バッジテキストは DOWN件数（最大 "99+" で切る）
- [ ] manifest.json の `action` に `default_icon` を設定する（緑アイコン）

## テスト戦略
- `computeBadge(heartbeats)` 純粋関数: DOWN件数0→''、1→'1'、100→'99+'

## 技術的考慮事項
- `chrome.action.setBadgeText` は Manifest V3 で使用可能（`action` パーミッション不要、`action` キー必須）
- バッジ更新は `runMonitoringCycle` の末尾で全モニターの最新ステータスを集計して実行
- 最新ステータスの集計は各モニターの最新heartbeatを取得する必要あり（DB読み取り）

## 実装手順
1. `src/background/badge.ts`: `updateBadge(db)` 実装（全モニターの最新HBを取得しDOWN数を計算）
2. `background/index.ts`: `runMonitoringCycle` 末尾で `updateBadge(db)` 呼び出し
3. `manifest.json`: `action.default_icon` に各サイズのアイコンを設定

## Definition of Done
- [ ] 既存テスト全パス
- [ ] DOWN時にバッジが赤で件数表示される
- [ ] 全UP回復時にバッジが消える
