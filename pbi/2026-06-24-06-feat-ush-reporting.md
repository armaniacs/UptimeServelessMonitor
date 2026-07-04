# PBI: USH連携レポート — 監視データを匿名ハッシュでUSHに集約できる

## ユーザーストーリー
開発者として、USHダッシュボードで発行したAPIキーをUSMに設定して、監視結果をUSHに自動レポートしたい、なぜなら複数デバイス・複数ユーザーの監視状況をサポート担当者が一元把握できるから

## ビジネス価値
- CSPのプレミアムサポートがUSHから顧客の監視状況を把握できる
- URLの平文を送らずSHA-256ハッシュで送ることでプライバシーを担保

## BDD受け入れシナリオ

```gherkin
Scenario: USH APIキーを設定してレポートが送信される
  Given 設定パネルでUSHエンドポイントとAPIキーを入力して保存した
  When  監視チェックが実行される
  Then  POST /v1/report がUSHエンドポイントに送信される
  And   リクエストボディの url_hash は sha256(url) の16進文字列である
  And   リクエストボディに監視対象URLの平文は含まれない

Scenario: USH設定がない場合はレポートを送信しない
  Given 設定パネルでUSH設定を入力していない
  When  監視チェックが実行される
  Then  USHへのHTTPリクエストは発生しない

Scenario: USH送信が失敗しても監視は継続する
  Given USHエンドポイントが503を返す状態
  When  監視チェックが実行される
  Then  heartbeats にはステータスが正常に記録される
  And   Chrome通知やUI表示には影響しない

Scenario: ハッシュ粒度 fqdn でレポートする
  Given モニターの hash_mode が "fqdn" に設定されている
  When  監視チェックが実行される
  Then  url_hash は sha256(hostname) の値である（フルURLではない）
```

## 受け入れ基準
- [ ] `hashUrl(url, hashMode)` 関数が SHA-256 ハッシュの16進文字列を返す
  - `path`: URL全体をハッシュ
  - `fqdn`: hostname のみをハッシュ
  - `domain`: 登録ドメイン（サブドメイン除去）のみをハッシュ
- [ ] `sendReport(ushConfig, monitor, heartbeat, probeType)` が `/v1/report` に POST する
- [ ] リクエストに `Authorization: Bearer {api_key}` ヘッダーが付く
- [ ] 送信データに URL 平文が含まれないことを単体テストで検証
- [ ] `sendReport` が例外を throw せず、失敗を握りつぶす（USH障害が監視に影響しない）
- [ ] SettingsPanel で USH endpoint + API key の設定保存・読み込みができる

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- モックUSHサーバー（`npx json-server` 等）を立てて POST が届くことを確認

### 単体テスト（Vitest）
- `hashUrl(url, mode)`
  - path モード: フルURL文字列のハッシュ
  - fqdn モード: `new URL(url).hostname` のハッシュ
  - domain モード: hostname の末尾2ラベルのハッシュ
  - 同じ入力は常に同じ出力
  - 出力は64文字の16進文字列
- `sendReport(ushConfig, monitor, heartbeat, 'usm')`
  - POST先が `${endpoint}/v1/report`
  - Authorization ヘッダーが `Bearer {api_key}`
  - ボディに URLの平文が含まれない（`JSON.stringify(body)` が url を含まない）
  - fetch 失敗でも例外を投げない

## 実装アプローチ
- **依存PBI**: PBI-01（Service Worker）
- `src/shared/hash.ts` → `hashUrl`
- `src/background/reporter.ts` → `sendReport`
- Service Worker の `runMonitor` 末尾で `settings.ush` があれば `sendReport` を呼ぶ

## 見積もり
3 SP

## 技術的考慮事項
- `crypto.subtle.digest('SHA-256', ...)` は Chrome拡張のService Worker内で使用可能
- `TextEncoder` も Service Worker 内で使用可能
- SettingsPanel の USH設定は `chrome.storage.local` に `settings.ush` として保存

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "hashUrl\|sha256\|sendReport\|ush" src/ 2>/dev/null
```

### 実装手順
1. `src/shared/hash.ts` に `hashUrl` を実装（テストファースト）
2. `src/background/reporter.ts` に `sendReport` を実装（テストファースト）
3. `src/background/index.ts` の `runMonitor` 末尾で `sendReport` を呼ぶ
4. `src/dashboard/components/SettingsPanel.vue` にUSH設定欄を追加

### 落とし穴
- `crypto.subtle` は非同期（Promise）なので `hashUrl` は `async` 関数
- `domain` モードはパブリックサフィックスリストを考慮しない簡易実装でよい（`split('.').slice(-2).join('.')` で十分）

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み（または curl でモック確認）
- [ ] `npx vitest run` が全件 PASS（URLが平文で漏れないことをテストで証明）
- [ ] コードレビュー完了
