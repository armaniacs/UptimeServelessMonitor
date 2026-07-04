# PBI: DNS/DoH監視 — DNSレコードの死活も監視できる

## ユーザーストーリー
開発者として、FQDNのDNS解決状況をDoHで定期確認したい、なぜならHTTP到達性とは別にDNS障害も検知したいから

## ビジネス価値
- HTTPと組み合わせることで「サイトは死んでいるがDNSは生きている」「DNSも落ちている」の判別ができる
- Chrome拡張内で生のDNSソケットは開けないため DoH（DNS over HTTPS）で代替する

## BDD受け入れシナリオ

```gherkin
Scenario: DNS監視を追加してUPを確認する
  Given ダッシュボードを開いている
  When  "example.com" を名前 "ExampleDNS" でDNSモニターとして追加する
  Then  1分以内に UP ステータスが表示される

Scenario: 存在しないドメインはDOWN判定される
  Given "nonexistent.invalid" をDNSモニターとして登録している
  When  監視チェックが実行される
  Then  status=0（DOWN）がheartbeatsに記録される

Scenario: DoHを無効化するとDNS監視は実行されない
  Given 設定でDoHが無効（doh_enabled: false）になっている
  When  DNS監視チェックが実行される
  Then  heartbeats に status=0 + message="DoH disabled" が記録される

Scenario: カスタムDoHプロバイダーを使用する
  Given 設定のDoHプロバイダーを "https://dns.google/resolve" に変更している
  When  DNS監視チェックが実行される
  Then  そのエンドポイントにクエリが送信される
```

## 受け入れ基準
- [ ] `type: "dns"` モニターを追加できる（AddMonitorModal に DNS タブ追加）
- [ ] `checkDns(fqdn, dohProvider, timeoutMs)` 関数がDoH JSONを fetch して DNS Status=0 なら UP、それ以外は DOWN
- [ ] タイムアウトはデフォルト5秒
- [ ] `doh_enabled: false` の場合は `checkDns` を呼ばず即 status=0 で記録する
- [ ] 設定でDoHプロバイダーURLを変更できる（PBI-08 の SettingsPanel と連携）
- [ ] 単体テストで checkDns が検証済み

## テスト戦略（t_wadaスタイル）

### E2Eテスト（手動）
- "google.com" を DNS 監視として追加し、1分後に UP になることを確認
- 存在しないドメインで DOWN になることを確認

### 単体テスト（Vitest）
- `checkDns(fqdn, provider, timeout)`
  - DoH が `{ Status: 0, Answer: [...] }` を返す → status=1
  - DoH が `{ Status: 3 }` (NXDOMAIN) を返す → status=0, message に "NXDOMAIN"
  - fetch が例外を投げる → status=0, message にエラー文字列
  - 正しいDoH URLにクエリが送信される（`?name=example.com&type=A`）

## 実装アプローチ
- **依存PBI**: PBI-01（Service Worker、DB スキーマ）
- `checkDns` は `src/background/monitor.ts` に追加
- Service Worker の `runMonitor` で `monitor.type === 'dns'` の場合に分岐

## 見積もり
3 SP

## 技術的考慮事項
- Cloudflare DoH: `https://cloudflare-dns.com/dns-query?name=<fqdn>&type=A`
  - Accept ヘッダー: `application/dns-json`
- DNS タイプは A レコードのみ確認（v1 スコープ）
- DoH プロバイダーが CORS を許可していること（Cloudflare / Google DNS は OK）

## 実装者向け注記

### 現状コードの確認
```bash
grep -rn "checkDns\|doh\|DoH\|dns-query" src/ 2>/dev/null
```

### 実装手順
1. `src/background/monitor.ts` に `checkDns` を追加（テストファースト）
2. `src/background/index.ts` の `runMonitor` に DNS 分岐を追加
3. `src/dashboard/components/AddMonitorModal.vue` に DNS タイプ選択を追加
4. Settings で DoH 設定を保存・読み込みできるよう `src/dashboard/components/SettingsPanel.vue` を更新

### 落とし穴
- `Accept: 'application/dns-json'` ヘッダーを忘れると Cloudflare が 400 を返す
- DoH の timeout は `AbortController` で実装（`Promise.race` は使わない — fetch の cleanup が不完全になる）

## Definition of Done
- [ ] 全BDDシナリオが手動確認済み
- [ ] `npx vitest run` が全件 PASS
- [ ] DoH 無効時のシナリオも手動確認済み
- [ ] コードレビュー完了
