# PBI-13: Push型監視（パッシブ heartbeat）

## ユーザーストーリー
**USMユーザーとして**、外部サービス（cronジョブ・バッチ処理等）が一定間隔でUSMに「生存報告」を送り、報告が来なくなったらDOWNとして検知したい、なぜなら **USMがプローブするのではなく、監視対象側が能動的に報告するパターン（Dead Man's Switch）が必要なケースがあるから**

## ビジネス価値
- 外部からHTTPSアクセスできないサービス（社内バッチ、cronジョブ）の監視が可能になる
- Uptime Kumaの「Push」モニタータイプと同等の機能を提供できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: 外部サービスが期待間隔内にPushを送ると UP
  Given "push" タイプのモニターが interval_sec=300 で設定されている
  And   USMがPush受信用のメッセージIDを発行している
  When  外部サービスが chrome.runtime.sendMessage でPushを送る
  Then  heartbeat.status = 1 で記録される

Scenario: Push間隔を超過するとDOWNを記録
  Given "push" タイプのモニターが interval_sec=300 で設定されている
  When  最後のPushから 300秒以上経過する
  Then  heartbeat.status = 0 で記録される
  And   ユーザーにChrome通知が届く

Scenario: Pushトークンを使ったURL形式のPush送信
  Given モニターにPushトークン "abc123" が発行されている
  When  外部サービスが chrome.runtime.sendMessage({ type: 'push', token: 'abc123' }) を送る
  Then  対応するモニターに heartbeat が記録される
```

---

## 受け入れ基準
- [x] `MonitorType` に `'push'` が追加される
- [x] `Monitor` に `push_token?: string` フィールドが追加される（UUID自動生成）
- [x] Push受信は `chrome.runtime.onMessageExternal` または `chrome.runtime.onMessage` で受け付ける
- [x] Push受信時に `heartbeat.status = 1` を記録する
- [x] 毎分tickで「最後のPushから interval_sec 超過」を検出し `status = 0` を記録する
- [x] ダッシュボードにPushトークン（コピー可能）と受信URL例を表示する
- [x] Push型モニターはUSMが能動的なfetchを行わない

## テスト戦略
### 単体テスト（`tests/unit/push.test.ts`）
- Push受信 → heartbeat status=1 記録
- 超過検知 → heartbeat status=0 記録
- 不正トークン → 無視される

## 技術的考慮事項
- `chrome.runtime.onMessageExternal` を使えば外部Webページからもメッセージ送信可能
- manifest.json に `"externally_connectable"` の設定が必要
- Pushトークンは `crypto.randomUUID()` で生成
- 毎分tickのrunMonitorCycleでpush型はfetchせず「タイムアウト超過チェック」のみ行う

---

## ジュニア開発者向け: 実装手順ガイド

### 全体像を掴む

Push型監視は「USMが外部にアクセスしに行く（プル型）」ではなく、「外部サービスがUSMに通知してくる（プッシュ型）」です。cronジョブやバッチ処理が「生きているよ」と毎分/毎時USMに送信し、送信が止まったらUSMがDOWNを検出します。

技術的には、Chrome拡張の `chrome.runtime.onMessageExternal` を使い、外部ページや他の拡張からメッセージを受け取ります。

---

### ステップ1: `types.ts` に型を追加する

ファイル: `src/shared/types.ts`

```typescript
// 変更前
export type MonitorType = 'http' | 'dns' | 'tcp' | 'keyword' | 'json_query' | 'websocket'

// 変更後
export type MonitorType = 'http' | 'dns' | 'tcp' | 'keyword' | 'json_query' | 'websocket' | 'push'
```

```typescript
// Monitor インターフェースに追加
export interface Monitor {
  // ... 既存フィールド ...
  push_token?: string  // push タイプのみ使用。crypto.randomUUID() で生成
}
```

---

### ステップ2: `manifest.json` に `externally_connectable` を追加する

ファイル: `manifest.json`

`"externally_connectable"` を追加しないと、外部ページから `chrome.runtime.sendMessage` を呼べません。

```json
{
  "manifest_version": 3,
  "name": "Uptime Serverless Monitor",
  "permissions": ["alarms", "notifications", "storage"],
  "host_permissions": ["<all_urls>"],
  "externally_connectable": {
    "matches": ["<all_urls>"]
  },
  ...
}
```

**注意:** `"<all_urls>"` はすべてのWebページからのメッセージを受け付けます。より安全にするには `"matches": ["https://*.your-domain.com/*"]` のように絞ってもよいですが、USMの場合は任意のサービスからのPushを受け付けたいので `<all_urls>` が適切です。

---

### ステップ3: `background/index.ts` に Push 受信処理を追加する

ファイル: `src/background/index.ts`

Push受信（外部からのメッセージ）と、タイムアウト検出（毎分tickで確認）の2つを追加します。

**Push受信ハンドラーを追加:**

```typescript
// 既存の onMessage ハンドラーの下に追加
chrome.runtime.onMessageExternal.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'push' && typeof msg.token === 'string') {
    void handlePushHeartbeat(msg.token)
    sendResponse({ ok: true })
  }
})

async function handlePushHeartbeat(token: string): Promise<void> {
  const monitor = await db.monitors
    .filter(m => m.type === 'push' && m.push_token === token && m.active === true)
    .first()
  if (!monitor) return  // 不正トークン → 無視
  
  await db.heartbeats.add({
    monitor_id: monitor.id!,
    status: 1,
    ping_ms: 0,
    message: 'push received',
    time: Date.now(),
  })
  await updateBadge()
}
```

**`runMonitor` 関数に push タイプのブランチを追加:**

`runMonitor` 関数の中の `if (monitor.type === 'dns')` から始まる型別分岐の中に追加します。

```typescript
// push 型はfetchしない — タイムアウト超過チェックのみ
if (monitor.type === 'push') {
  await checkPushTimeout(monitor, settings)
  return  // checker は不要なので早期リターン
}
```

そして `checkPushTimeout` 関数を追加:

```typescript
async function checkPushTimeout(monitor: Monitor, settings: AppSettings): Promise<void> {
  const latest = await db.heartbeats
    .where('monitor_id')
    .equals(monitor.id!)
    .reverse()
    .limit(1)
    .first()
  
  const now = Date.now()
  const timeoutMs = monitor.interval_sec * 1000 * 2  // 2倍の猶予（例: 300秒設定 → 600秒で検出）
  
  if (latest && now - latest.time < timeoutMs) return  // まだタイムアウトしていない
  if (latest?.status === 0) return  // すでにDOWN記録済みで変化なし
  
  const heartbeat = {
    monitor_id: monitor.id!,
    status: 0 as const,
    ping_ms: 0,
    message: `push timeout: no heartbeat for ${Math.round((now - (latest?.time ?? now)) / 1000)}s`,
    time: now,
  }
  await db.heartbeats.add(heartbeat)
  await notifyIfChanged(monitor, 0, settings)
}
```

**重要な落とし穴:**
- `runMonitor` は `push` タイプのとき `checker` を使わずに早期 `return` すること。そうしないと `checkWithRetry(undefined, ...)` でエラーになります。
- 超過判定の「2倍の猶予」は調整可能ですが、`interval_sec` ちょうどで判定すると毎分tick（1分間隔）のズレで誤検知が出やすいです。

---

### ステップ4: テストを先に書く（TDD）

ファイル: `tests/unit/push.test.ts` を新規作成します。

```typescript
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '@/db'

// handlePushHeartbeat と checkPushTimeout は background/index.ts からエクスポートする必要がある
// テストのために export する（テスト用エクスポートはファイル末尾にまとめるとわかりやすい）
import { handlePushHeartbeat, checkPushTimeout } from '@/background/push'
// ※ push専用ファイルに切り出すか、index.tsから export するかは実装者が選ぶ

describe('Push heartbeat', () => {
  beforeEach(async () => {
    await db.monitors.clear()
    await db.heartbeats.clear()
  })

  it('正しいトークンでPushを受信するとheartbeat status=1が記録される', async () => {
    const id = await db.monitors.add({
      name: 'batch-job', type: 'push', url: '', hash_mode: 'path',
      interval_sec: 300, active: true, push_token: 'token-abc',
    })
    
    await handlePushHeartbeat('token-abc')
    
    const hb = await db.heartbeats.where('monitor_id').equals(id).first()
    expect(hb?.status).toBe(1)
    expect(hb?.message).toBe('push received')
  })

  it('不正なトークンは無視される', async () => {
    await handlePushHeartbeat('invalid-token')
    const count = await db.heartbeats.count()
    expect(count).toBe(0)
  })

  it('タイムアウト超過でheartbeat status=0が記録される', async () => {
    const id = await db.monitors.add({
      name: 'batch-job', type: 'push', url: '', hash_mode: 'path',
      interval_sec: 300, active: true, push_token: 'token-xyz',
    })
    // 最後のPushが10分前（タイムアウトは600秒 = 10分）
    await db.heartbeats.add({
      monitor_id: id, status: 1, ping_ms: 0, message: 'push received',
      time: Date.now() - 700_000,  // 700秒前
    })
    
    // checkPushTimeout を直接呼んでテスト
    // 実際には runMonitor から呼ばれる
    const monitor = await db.monitors.get(id)
    await checkPushTimeout(monitor!, DEFAULT_SETTINGS)
    
    const latest = await db.heartbeats
      .where('monitor_id').equals(id).reverse().limit(1).first()
    expect(latest?.status).toBe(0)
  })
})
```

**テスト実行:** `make test` で全テストが通ることを確認してから実装を進めてください。

---

### ステップ5: AddMonitorModal.vue に push タイプを追加する

ファイル: `src/dashboard/components/AddMonitorModal.vue`

push タイプボタンを追加し、push 専用フィールド（Pushトークン表示）を追加します。

```typescript
// type ボタン配列に 'push' を追加
const types: MonitorType[] = ['http', 'dns', 'tcp', 'websocket', 'keyword', 'json_query', 'push']

// typeDesc に追加
const typeDesc: Record<string, string> = {
  // ... 既存 ...
  push: '外部サービスからのPush（Dead Man\'s Switch）',
}

// push トークン（新規追加時は自動生成、編集時は既存値を使う）
const pushToken = ref(props.initial?.push_token ?? crypto.randomUUID())
```

```html
<!-- push 固有フィールド（template v-if="type === 'push'"） -->
<template v-if="type === 'push'">
  <div class="bg-gray-800 rounded-lg p-3 space-y-2">
    <p class="text-xs text-gray-400">Pushトークン（外部サービスがこのトークンでUSMに通知します）</p>
    <div class="flex gap-2 items-center">
      <code class="flex-1 text-green-400 text-xs font-mono break-all">{{ pushToken }}</code>
      <button
        class="text-xs text-gray-400 hover:text-white px-2 py-1 bg-gray-700 rounded"
        @click="navigator.clipboard.writeText(pushToken)"
      >コピー</button>
    </div>
    <p class="text-xs text-gray-500">
      送信例: <code>chrome.runtime.sendMessage('{{ extensionId }}', &#123; type: 'push', token: '{{ pushToken }}' &#125;)</code>
    </p>
  </div>
</template>
```

`submit()` 内の `data` オブジェクトに `push_token` を追加:

```typescript
const data: Omit<Monitor, 'id'> = {
  // ... 既存フィールド ...
  push_token: type.value === 'push' ? pushToken.value : undefined,
}
```

**拡張機能IDの取得:**
```typescript
const extensionId = chrome.runtime.id  // Service Worker以外でも使える
```

---

### 実装の分割について

`handlePushHeartbeat` と `checkPushTimeout` を `src/background/index.ts` に直接書くと大きくなるので、`src/background/push.ts` に切り出して export し、`index.ts` で import することを推奨します。こうすると単体テストから import しやすくなります。

---

## Definition of Done
- [x] 単体テスト全パス
- [x] 既存テスト全パス（cleanup.test.ts の既存失敗を除く）
- [x] Push送信でheartbeatが記録されることをダッシュボードで確認
- [x] タイムアウト超過でDOWN記録・通知が届くことを確認
