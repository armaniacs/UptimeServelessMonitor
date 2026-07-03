# PBI-42: onMessageExternal タイミングサイドチャネル修正

## 背景

Checking Team レビュー（Blue Team: 90/100、Domain Logic Expert: 85/100）で Medium 指摘。

## 問題

`src/background/index.ts` の `onMessageExternal` は、`isValidPushToken(msg.token)` の評価結果により、`sendResponse({ ok: true })` の呼び出しが同期的（else ブランチ）か非同期的（if ブランチの `.then()` 内部）かに分岐する。

外部呼び出し元が応答時間を測定することで、トークンが UUID v4 形式を満たすかどうかを判別できる。コメント（94-97行目）ではレスポンス有無による状態リークを防ぐ意図が明記されているが、タイミングサイドチャネルは考慮されていない。

## 目標

トークン形式の妥当性による応答タイミングの差異を排除し、防御深度を向上させる。

## 受け入れ基準

- [ ] 無効形式のトークンでも最小限の非同期遅延を入れてから `sendResponse` する
- [ ] または `isValidPushToken` のチェックを `handlePushHeartbeat` 内部に移動して同期的な分岐をなくす
- [ ] 既存の全テストが引き続きパスする

## 実装方針

### 案 A: 非同期遅延の追加

```typescript
if (msg?.type === 'push' && typeof msg.token === 'string') {
  void handlePushHeartbeat(msg.token).then(() => {
    sendResponse({ ok: true })
  })
} else {
  // 無効形式でも非同期パスを通す
  void Promise.resolve().then(() => {
    sendResponse({ ok: true })
  })
}
```

### 案 B: トークンチェックを handlePushHeartbeat に委譲

```typescript
// push.ts 内で isValidPushToken をチェック
export async function handlePushHeartbeat(token: string): Promise<void> {
  if (!isValidPushToken(token)) {
    console.warn('[USM] push rejected')
    return
  }
  // ... existing logic
}

// index.ts
if (msg?.type === 'push' && typeof msg.token === 'string') {
  void handlePushHeartbeat(msg.token).then(() => {
    sendResponse({ ok: true })
  })
} else {
  sendResponse({ ok: true })
}
```

## 見積もり

⭐（小、〜半日）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] テストが追加され、パスする
- [ ] `pbi/00-pbi-index.md` が更新されている
