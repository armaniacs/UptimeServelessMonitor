# PBI-40: Offscreen Document 回復レイテンシ改善

## 背景

Checking Team レビュー（System Architect: 70/100、Edge & Mobile Strategist: 90/100）で High/Medium 指摘。

## 問題

Offscreen Document が死亡すると、次回の DB 操作は必ず 10 秒間の `sendToOffscreenWithTimeout` 待機 → `resetOffscreenReady()` → `ensureOffscreen()` → リトライ という経路を通る。

1. **監視サイクル内で Offscreen 死亡が発生した場合**: `pingOffscreen()` がサイクル先頭で死亡を検出できれば良いが、サイクル実行中に死亡した場合は残りの並列 DB 操作が全てカスケード的に 10 秒タイムアウト + 回復待ちに突入する。回復に成功しても 10〜20 秒が経過しており、次サイクルまでに SW が 30 秒アイドルタイムアウトで kill されるリスクがある。
2. **`DEFAULT_SEND_TIMEOUT_MS = 10_000` は固定値**: モニター数や DB 負荷に応じたチューニングができない。
3. **即座に Offscreen を破棄**: ping タイムアウト時に即座に close + recreate する（最大3回）。低スペック端末では CPU スパイク・バッテリー消費を引き起こす。一時的なメッセージチャネルの輻輳が原因の場合が多い。

## 目標

1. Offscreen 死亡検出の回復レイテンシを短縮する
2. 破壊的回復の前に short grace period のリトライを追加する
3. 同時タイムアウトが N 回の Offscreen 再生成を行わないよう共有 Promise に集約する

## 受け入れ基準

- [ ] `sendToOffscreen()` の回復パスを 1 つの共有 Promise に集約し、N 個の同時タイムアウトが N 回の Offscreen 再生成を行わない
- [ ] ping 失敗の後に 1〜2 秒の grace period リトライを追加し、破壊的回復（close + recreate）の前に一時的な輻輳からの回復を試みる
- [ ] タイムアウト値をパラメーター化し、`pingOffscreen()` の短いタイムアウト（5秒）と DB 操作のタイムアウト（10秒）を分離しつつ、環境に応じた調整を可能にする
- [ ] Offscreen 永続障害時にユーザーへの通知またはエラー状態の永続化を行う（SRE/Ops 指摘の対応）

## 実装方針

### 共有回復 Promise

```typescript
let _recoveryPromise: Promise<void> | null = null

async function recoverOffscreen(): Promise<void> {
  if (_recoveryPromise) return _recoveryPromise
  _recoveryPromise = (async () => {
    try {
      if (await chrome.offscreen.hasDocument()) {
        await chrome.offscreen.closeDocument()
      }
    } catch { /* ignore */ }
    resetOffscreenReady()
    await ensureOffscreen()
  })()
  try {
    await _recoveryPromise
  } finally {
    _recoveryPromise = null
  }
}
```

### Grace Period リトライ

```typescript
// pingOffscreen 内、回復着手前
await new Promise(resolve => setTimeout(resolve, 1_000))
const retry = await sendToOffscreenWithTimeout<string>({ type: 'db.ping' }, timeoutMs)
if (retry?.ok && retry.data === 'pong') return true
// → ここで初めて recoverOffscreen() に進む
```

## 見積もり

⭐⭐⭐（大、2日以上）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] テストが追加され、パスする
- [ ] `pbi/00-pbi-index.md` が更新されている
