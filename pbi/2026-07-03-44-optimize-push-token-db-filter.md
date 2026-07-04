# PBI-44: Push トークン照合の DB 層フィルタリング

## 背景

Checking Team レビュー（System Architect: 70/100、Tuning Expert: 90/100）で Medium 指摘。

## 問題

`handlePushHeartbeat()` は `db.monitorsGetAll()` で全モニターをロードした後、JavaScript の `Array.find()` で push トークンの照合を行っている。

- 100 モニター中 80 が HTTP モニターの場合、80 回の無駄な `type !== 'push'` 判定が発生する
- `timingSafeEqual` による定数時間比較のセキュリティ利点が、ループ回数がモニター数に比例する点で部分的に相殺される（攻撃者はレスポンスタイムからモニター総数を推測可能）
- `DbInterface` に型フィルター付きクエリが存在しないため、同様のパターンが将来の機能追加でも繰り返される可能性がある

## 目標

DB 層で push トークンによるフィルタリングを行い、アプリケーション層での全モニター走査を排除する。

## 受け入れ基準

- [ ] `DbInterface` に `monitorsGetByPushToken(token: string)` または `monitorsGetAll({ type?: MonitorType })` を追加
- [ ] `handlePushHeartbeat()` が新しいクエリを使用する
- [ ] Worker 側の SQL が `SELECT * FROM monitors WHERE push_token = ? AND active = 1` を発行する
- [ ] 既存の全テストが引き続きパスする

## 実装方針

```typescript
// interface.ts
monitorsGetByPushToken(token: string): Promise<Monitor | null>

// worker.ts
case 'monitors.getByPushToken': {
  const rows = await db.run(
    'SELECT * FROM monitors WHERE push_token = ? AND active = 1 LIMIT 1',
    [req.token]
  )
  return { ok: true, data: rows?.[0] ? rowToMonitor(rows[0]) : null }
}

// push.ts
const monitor = await db.monitorsGetByPushToken(token)
if (!monitor) {
  console.warn('[USM] push rejected')
  return
}
```

## 見積もり

⭐（小、〜半日）

## Definition of Done

- [ ] 全受け入れ基準が満たされている
- [ ] テストが追加され、パスする
- [ ] `pbi/00-pbi-index.md` が更新されている
