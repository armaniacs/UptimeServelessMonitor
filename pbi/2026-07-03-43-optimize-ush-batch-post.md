# PBI-43: USH レポートのバッチ POST 化

## 背景

Checking Team レビュー（FinOps Consultant: 90/100）で Medium 指摘。

## 問題

各監視サイクルで `Promise.allSettled(activeMonitors.map(...))` により全アクティブモニターの結果が個別の HTTP POST で USH エンドポイントに送信される。`reporter.ts` のリクエストボディは `monitors: [{...}]`（単一要素配列）であり、複数モニターの結果を1リクエストにバッチ化する設計になっていない。

**コスト式**: `POST数/日 = モニター数 × (86400 / interval_sec)`

30モニター・60秒間隔で **43,200 POST/日**。バッチ化で1POST/サイクルにすれば **1,440 POST/日** となり、約 **97% 削減** 可能。

## 目標

監視サイクル内の全モニター結果を1回のバッチ POST にまとめる。

## 受け入れ基準

- [ ] `runMonitoringCycle` 内で全モニターの Heartbeat を収集し、サイクル終了後に1回のバッチ POST にまとめる
- [ ] `reporter.ts` の `monitors` 配列が複数要素に対応する
- [ ] 既存の USH レポートテストが引き続きパスする
- [ ] バッチ送信失敗時のリトライ動作が定義される

## 実装方針

```typescript
// runMonitoringCycle 内
const results = await Promise.allSettled(
  activeMonitors.map(m => runMonitor(m, settings))
)

// サイクル終了後にバッチ送信
const heartbeats = results
  .filter((r): r is PromiseFulfilledResult<Heartbeat> => r.status === 'fulfilled')
  .map(r => r.value)

if (settings.ush) {
  await sendBatchReport(heartbeats, settings.ush)
}
```

## 見積もり

⭐⭐（中、1日）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] テストが追加され、パスする
- [ ] `pbi/00-pbi-index.md` が更新されている
