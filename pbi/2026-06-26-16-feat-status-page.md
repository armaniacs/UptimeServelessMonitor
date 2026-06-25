# PBI-16: ローカルステータスページ

## ユーザーストーリー
**USMユーザーとして**、監視中のサービス一覧と現在の稼働状況をシンプルな1ページで確認・共有したい、なぜなら **チームメンバーやステークホルダーに現在の状況を一目で伝えるページが欲しいから**

## ビジネス価値
- Uptime Kumaのステータスページと同等のビューを提供
- 拡張機能のダッシュボードとは別に、閲覧専用の整理されたページを提供できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: ステータスページを開く
  Given 3つのモニターが登録されている
  When  ユーザーがダッシュボードの "ステータスページ" ボタンを押す
  Then  新しいタブに全モニターの稼働状況一覧が表示される
  And   各モニターの名前・現在ステータス・稼働率・ハートビートバーが表示される

Scenario: 全サービスが正常なとき
  Given 全モニターが UP
  When  ステータスページを開く
  Then  ページ上部に "All Systems Operational" と表示される

Scenario: 1つでもDOWNのとき
  Given 1つ以上のモニターが DOWN
  When  ステータスページを開く
  Then  ページ上部に "Partial Outage" または "Major Outage" と表示される
```

---

## 受け入れ基準
- [ ] `src/status/index.html` と `src/status/App.vue` を新規作成する
- [ ] `vite.config.ts` の `rollupOptions.input` にステータスページを追加する
- [ ] ダッシュボードの `SettingsPanel.vue` に「ステータスページを開く」ボタンを追加する
- [ ] ステータスページは読み取り専用（編集UI不要）
- [ ] 表示内容: 全体ステータスバナー、各モニターのカード（名前・UP/DOWN・稼働率24h・ハートビートバー）
- [ ] 自動リフレッシュ: 30秒ごとにDBから再取得
- [ ] ステータスページは `web_accessible_resources` に追加する

## テスト戦略
- 全体ステータス判定ロジック（全UP/一部DOWN/全DOWN）を純粋関数として単体テスト

## 技術的考慮事項
- ステータスページも同じ Dexie DB にアクセスできる（同一拡張内のページ）
- `useMonitors` + `useHeartbeats` composables を再利用
- 外部公開は不可（Chrome拡張のローカルページのため）
- 将来的にスクリーンショットで共有するユースケースを想定したシンプルなレイアウト

## 実装手順
1. `src/status/` ディレクトリ作成、`index.html` + `App.vue` + `main.ts`
2. `vite.config.ts`: input に `status: 'src/status/index.html'` 追加
3. `manifest.json`: `web_accessible_resources` にステータスページ追加
4. `SettingsPanel.vue`: 「ステータスページ」ボタン追加
5. 全体ステータス判定ロジック実装・単体テスト

## Definition of Done
- [ ] 単体テスト全パス（全体ステータス判定）
- [ ] 既存テスト全パス
- [ ] ステータスページが正しく表示される
- [ ] 30秒ごとに自動更新される
