# PBI: HTTP監視MVP — 監視を追加して今すぐ死活確認できる

## ユーザーストーリー
開発者として、HTTPサービスのURLを登録して1分ごとの死活確認結果をダッシュボードで見たい、なぜならブラウザを開いている間に障害をすぐ気づけるから

## ビジネス価値
- 外部サーバー不要・インストール直後から無料で使える最小の死活監視
- 1件でも監視が動けばUSMの価値が証明される

## BDD受け入れシナリオ

```gherkin
Scenario: HTTP監視を追加して結果を確認する
  Given ダッシュボードを開いている
  When  "https://example.com" を名前 "Example" でHTTPモニターとして追加する
  Then  ダッシュボードに "Example" が表示される
  And   1分以内に最新ステータス（UP/DOWN）が表示される

Scenario: 監視を無効化する
  Given "Example" モニターが登録されている
  When  モニターをOFFに切り替える
  Then  そのモニターは次の監視サイクルで実行されない

Scenario: 監視を削除する
  Given "Example" モニターが登録されている
  When  削除ボタンを押して確認する
  Then  ダッシュボードから "Example" が消える
  And   関連する計測ログも削除される

Scenario: 不正なURLを入力する
  Given 監視追加モーダルを開いている
  When  URL欄を空のまま追加ボタンを押す
  Then  追加されない（バリデーションエラー）
```

## 受け入れ基準
- [ ] popup（またはタブ）でダッシュボードが開く
- [ ] モニター追加モーダルから HTTP 監視を登録できる
- [ ] Service Worker が chrome.alarms で1分ごとに起動し、active=true のモニターを fetch() で確認する
- [ ] キャッシュバスター `?_usm=<timestamp>` がURLに付与される
- [ ] タイムアウトはデフォルト10秒
- [ ] 結果（status, ping_ms, message, time）が IndexedDB の heartbeats テーブルに保存される
- [ ] ダッシュボードに最新ステータス（UP=緑 / DOWN=赤 / 未計測=グレー）が表示される
- [ ] モニターのON/OFF切り替えができる
- [ ] モニターの削除（関連heartbeatsも削除）ができる
- [ ] TypeScript の型エラーなし
- [ ] 単体テストがすべて PASS する

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- Chrome拡張をロードしてモニターを追加し、1分後にステータスが表示されることを確認

### 単体テスト（Vitest）
- `checkHttp(url, timeout)` — 200で status=1、500で status=0、fetch例外で status=0
- `checkHttp` がキャッシュバスタークエリを付与することを確認
- monitors CRUD (add/update/delete) が IndexedDB に正しく反映される

## 実装アプローチ
- **Outside-In**: DB スキーマ → checkHttp → Service Worker → UI の順
- **Red-Green-Refactor**: 各レイヤーで TDD サイクル

## 見積もり
8 SP（プロジェクト基盤セットアップを含む）

## 技術的考慮事項
- 依存: なし（このPBIが基盤）
- スタック: TypeScript + Vite + @crxjs/vite-plugin + Dexie.js + Vue 3 + Tailwind CSS v4
- manifest.json の host_permissions: `<all_urls>`（CORS回避のため）
- Service Worker は Manifest V3 のため ES Module 形式で記述

## 実装者向け注記

### 現状コードの確認
```bash
find src/ -type f 2>/dev/null || echo "src/ なし"
```
→ 未実装であることを確認済み（2026-06-24）

### 実装手順
1. `npm init` → `package.json` 作成、依存関係インストール
2. `vite.config.ts` + `tsconfig.json` 作成
3. `manifest.json` 作成（Manifest V3）
4. `src/shared/types.ts` — Monitor / Heartbeat 型定義
5. `src/db/schema.ts` — Dexie UsmDatabase クラス
6. `src/db/index.ts` — db シングルトン export
7. `src/background/monitor.ts` — checkHttp 実装（テストファースト）
8. `src/background/index.ts` — Service Worker（alarms + fetch + heartbeats 保存）
9. `src/dashboard/` — Vue 3 ダッシュボード（MonitorList, AddMonitorModal, MonitorCard 最小版）

### 落とし穴
- chrome.alarms の最小間隔は1分。`periodInMinutes: 1` は正確には60秒ではなく「約1分」
- Dexie の `where('active').equals(1)` は Boolean ではなく Number 1 で比較する（IndexedDB の制約）
- @crxjs/vite-plugin は beta 版のため package.json で `"@crxjs/vite-plugin": "2.0.0-beta.27"` と固定すること
- ダッシュボードHTMLは `src/dashboard/index.html` に置き、manifest.json の `action.default_popup` で参照する

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み（E2Eテスト）
- [ ] `npx vitest run` が全件 PASS
- [ ] `npx tsc --noEmit` がエラーなし
- [ ] `npm run build` が成功し dist/ が生成される
- [ ] Chrome拡張として読み込めてダッシュボードが表示される
- [ ] コードレビュー完了
