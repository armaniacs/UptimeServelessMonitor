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

## ジュニア開発者向け: スパイク手順ガイド

### このスパイクで「やること」と「やらないこと」

**やること**
- Chrome拡張のドキュメントを読み、実際に小さなコードを書いて動作確認する
- 動いた/動かなかった結果をこのPBIファイルに追記する

**やらないこと**
- 完全な実装をしない（スパイクは調査だけ）
- 1つの候補が難しそうでも諦めず、次の候補を試す

---

### ステップ1: `chrome.webRequest.getSecurityInfo` を試す（最優先）

まず `manifest.json` に `"webRequest"` パーミッションを一時的に追加して試す:

```json
// manifest.json の "permissions" に追加
"permissions": ["alarms", "notifications", "storage", "webRequest"]
```

次に `src/background/index.ts` に以下を**一時的に**追記して Chrome にリロードし、DevToolsのService Workerコンソールで確認:

```typescript
// 試験コード（スパイク確認後は削除する）
chrome.webRequest.onHeadersReceived.addListener(
  async (details) => {
    try {
      const secInfo = await chrome.webRequest.getSecurityInfo(
        details.requestId,
        { certificateChainIncluded: true }
      )
      console.log('[SSL Spike]', details.url, secInfo)
      // secInfo.certificates[0].validityPeriodNsが取れるか確認
    } catch (e) {
      console.error('[SSL Spike] Error:', e)
    }
  },
  { urls: ['https://*/*'] },
  ['responseHeaders']
)
```

**確認すること:**
- `secInfo.certificates[0].validityPeriodNs` に値が入るか
- MV3 の Service Worker で `chrome.webRequest` がそもそも動くか（`chrome.webRequest is not defined` エラーが出ないか）
- `getSecurityInfo` が非推奨になっていないか

---

### ステップ2: CT ログ API（crt.sh）を試す（候補Bが動かない場合）

```typescript
// crt.sh の非公式 API でドメインの証明書情報を取得する試み
const domain = 'example.com'
const resp = await fetch(`https://crt.sh/?q=${domain}&output=json`)
const certs = await resp.json()
// 最新の証明書を探して not_after（有効期限）を確認
const latest = certs.sort((a: any, b: any) =>
  new Date(b.not_after).getTime() - new Date(a.not_after).getTime()
)[0]
console.log('Cert expires:', latest.not_after)
```

**確認すること:**
- レスポンスが返ってくるか（CORS エラーにならないか）
- `not_after` フィールドに有効期限が入っているか
- リクエストが遅すぎないか（5秒以内が望ましい）

---

### ステップ3: 結果をこのPBIに追記する

調査結果を以下の形式でこのPBIファイルの末尾に追記すること:

```markdown
## スパイク結果（YYYY-MM-DD 調査）

### 候補B: webRequest.getSecurityInfo
- 結果: ✅ 動作した / ❌ 動作しなかった
- 理由: ...
- コードサンプル: ...

### 候補E: crt.sh CT ログ
- 結果: ✅ 動作した / ❌ 動作しなかった
- 理由: ...

### 結論
- 採用するアプローチ: ...
- 次のアクション: 実装PBI作成 / このPBIをCloseする
```

---

## 参考リンク
- Chrome拡張 webRequest API: https://developer.chrome.com/docs/extensions/reference/api/webRequest
- getSecurityInfo: https://developer.chrome.com/docs/extensions/reference/api/webRequest#method-getSecurityInfo
- crt.sh (CT log search API): https://crt.sh
