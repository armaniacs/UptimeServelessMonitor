# PBI-11: SSL証明書有効期限監視 — スパイク調査

## ユーザーストーリー
**USMユーザーとして**、監視対象のHTTPS URLのSSL証明書有効期限を確認したい、なぜなら **証明書失効による突然のサービス停止を事前に検知して対処できるから**

## ビジネス価値
- 証明書失効はサービス全体の即停止につながる最も避けたいインシデントの一つ
- Uptime Kumaが「Cert Exp. 258 days」として表示している機能と同等
- 有効期限30日前・7日前に通知することで先手を打てる

---

## これはスパイクPBI

**技術的不確実性が高いため、実装前に調査が必要。** このPBIは実装ではなく調査と実現可能性の判定を目的とする。

スパイク成果物:
1. 実現可能なアプローチとそのコードサンプル
2. 制約・制限事項の明確化
3. 実装PBIへの分割提案（または「実現不可」の判定）

---

## 調査すべき技術的課題

### 課題1: MV3 Service Workerから証明書情報を取得できるか？

**候補A: `chrome.certificateProvider` API**
- 目的は証明書のプロバイダー（提供側）向けで、取得（読み取り）用ではない
- → **証明書有効期限の取得には使えない可能性が高い**

**候補B: `chrome.webRequest` の `onHeadersReceived` + SecurityInfo**
- MV2では `chrome.webRequest.getSecurityInfo()` で証明書情報取得可能だった
- MV3では `chrome.declarativeNetRequest` に移行中。`getSecurityInfo` が使えるか要確認
- → **調査ポイント: MV3でgetSecurityInfoは利用可能か？**

**候補C: Content Script経由**
- ページの `document.location` からはSSL情報は取れない
- → **不可**

**候補D: 外部API（第三者サービス）**
- SSL Labsなどの外部APIに問い合わせる
- ユーザーの監視対象URLが外部に漏れる → プライバシー問題
- → **USMのコンセプト（外部サーバー不要）と相反するため不可**

**候補E: DoH/DNS経由でCT（証明書透明性）ログを参照**
- Cloudflare等がCTログAPIを提供しているケースがある
- 有効期限は取得できるが精度・可用性の懸念あり
- → **調査ポイント: 実用的なCT APIが存在するか？**

### 課題2: 取得できた場合、何を保存・表示するか？

- `Monitor` に `cert_expiry?: number`（Unix timestamp ms）を追加
- `StatsSummary` に「証明書残日数」カラムを追加（PBI-09の統計サマリー拡張）
- 30日以内: 黄色警告、7日以内: 赤色警告、期限切れ: DOWN扱い

### 課題3: チェック頻度

- 証明書有効期限は毎分チェックする必要はない → 1日1回で十分
- `chrome.alarms` で別の daily alarm を設定するか、既存の毎分tickで「最後のチェックから24h経過」を確認する

---

## BDD受け入れシナリオ（スパイク後に確定）

```gherkin
Scenario: SSL証明書の有効期限を表示する（実装可能な場合）
  Given https://example.com を監視しているモニターがある
  When  SSL証明書チェックが実行される
  Then  StatsSummaryパネルに「証明書残 N日」が表示される

Scenario: 証明書残日数が30日以内のとき警告表示
  Given SSL証明書の有効期限まで25日
  When  ダッシュボードを開く
  Then  残日数が黄色で表示される

Scenario: 証明書残日数が7日以内のとき危険表示
  Given SSL証明書の有効期限まで5日
  When  ダッシュボードを開く
  Then  残日数が赤で表示され通知が届く
```

---

## スパイクの成果基準（Definition of Done）

- [ ] 候補A〜Eについてコードレベルで動作確認（またはMDNドキュメントで不可と確認）
- [ ] 実現可能なアプローチが1つ以上特定できた場合: 実装PBIを作成
- [ ] 全アプローチが不可と判明した場合: その根拠をこのPBIに記録して Close
- [ ] スパイク期間の目安: 半日（4時間）

---

## 調査手順

```bash
# 1. chrome.webRequest.getSecurityInfo の MV3 対応状況を確認
# Chrome拡張 API ドキュメント: chrome.webRequest の MV3 サポート状況

# 2. 実際に MV3 拡張で試す最小コード
chrome.webRequest.onHeadersReceived.addListener(
  async (details) => {
    const securityInfo = await chrome.webRequest.getSecurityInfo(
      details.requestId,
      { certificateChainIncluded: false }
    )
    console.log(securityInfo)
  },
  { urls: ['https://*/*'] },
  ['responseHeaders']
)
# → manifest.json に "webRequest" パーミッション追加が必要
# → MV3 で webRequest がブロッキングではなく観察のみ可能か確認
```

---

## 実装者向け注記

### 調査の優先順位
1. まず Chrome拡張 MV3 の `chrome.webRequest.getSecurityInfo` MDN/Chromeドキュメントを確認
2. 次に実際にService Worker内で `chrome.webRequest` を使う最小実装を試す
3. うまくいかなければ CT ログ API（crt.sh等）の実用性を確認

### 注意
- `webRequest` を追加すると Chrome Web Store の審査が厳しくなる可能性あり
- `<all_urls>` のhost_permissionsはすでにあるが、`webRequest`パーミッション追加は別途必要

---

## 参考リンク
- Chrome拡張 webRequest API: https://developer.chrome.com/docs/extensions/reference/api/webRequest
- getSecurityInfo: https://developer.chrome.com/docs/extensions/reference/api/webRequest#method-getSecurityInfo
- crt.sh (CT log search API): https://crt.sh
