# PBI-17: メンテナンス期間設定

## ユーザーストーリー
**USMユーザーとして**、定期メンテナンス時間帯はDOWN通知を抑制したい、なぜなら **計画的なメンテナンス中に誤報アラートが届くのを避けたいから**

## ビジネス価値
- 計画停止中の誤報通知をゼロにできる
- Uptime Kumaのメンテナンス機能と同等の体験

---

## BDD受け入れシナリオ

```gherkin
Scenario: メンテナンス期間中はDOWN通知を送らない
  Given 毎週日曜 02:00〜04:00 がメンテナンス期間として設定されている
  When  日曜 03:00 にモニターが DOWN を検知する
  Then  heartbeat は DOWN として記録される（データは残す）
  And   Chrome通知は送信されない

Scenario: メンテナンス期間外ではDOWN通知を送る
  Given 同じメンテナンス設定がある
  When  月曜 10:00 にモニターが DOWN を検知する
  Then  heartbeat は DOWN として記録される
  And   Chrome通知が送信される

Scenario: 一時的なメンテナンス（単発）を設定する
  Given 2026-07-01 10:00〜12:00 の単発メンテナンスが設定されている
  When  その時間帯にDOWNが検知される
  Then  通知が抑制される
  And   時間帯を過ぎると自動的にメンテナンスが終了する
```

---

## 受け入れ基準
- [x] `Maintenance` インターフェースを `types.ts` に追加する
  - `id?: number`
  - `title: string`
  - `monitor_ids: number[]`（空 = 全モニター対象）
  - `type: 'recurring' | 'once'`
  - 繰り返しの場合: `weekdays: number[]`（0=日〜6=土）, `start_time: string`（"HH:MM"）, `duration_minutes: number`
  - 単発の場合: `start_at: number`（Unix ms）, `end_at: number`
- [x] `db/schema.ts` に `maintenances` テーブルを追加する（DBバージョン3 ※PBI-18でversion 2を使用済みのため）
- [x] `background/index.ts` の通知送信前に「現在メンテナンス中か」をチェックする
- [x] `SettingsPanel.vue` または専用の `MaintenancePanel.vue` でメンテナンス設定UIを提供する
- [x] メンテナンス中のモニターカードにはアイコンで明示する

## テスト戦略
### 単体テスト（`tests/unit/maintenance.test.ts`）
- 現在時刻がrecurring期間内 → isInMaintenance=true
- 現在時刻がrecurring期間外 → isInMaintenance=false
- 単発メンテナンスの開始前・期間中・終了後
- monitor_ids 指定ありの場合のフィルタリング

## 技術的考慮事項
- `isInMaintenance(maintenance, monitorId, now)` を純粋関数として実装してテストしやすくする
- DB version 3 が必要（maintenances テーブル追加。PBI-18 で version 2 を使用済み）

---

## ジュニア開発者向け: 実装手順ガイド

### 全体像を掴む

このPBIの核心は「現在時刻がメンテナンス期間内か判定する純粋関数 `isInMaintenance`」です。通知を抑制するだけで、heartbeatの記録は普通どおり行います（データは残す）。

DBに新しいテーブルを追加するため、Dexieのバージョンアップが必要です。バージョンアップの方法を正しく理解することが最重要ポイントです。

---

### ステップ1: `types.ts` に `Maintenance` 型を追加する

ファイル: `src/shared/types.ts`

```typescript
export interface Maintenance {
  id?: number
  title: string
  monitor_ids: number[]   // 空配列 = 全モニター対象
  type: 'recurring' | 'once'
  // recurring の場合
  weekdays?: number[]         // 0=日, 1=月, ..., 6=土
  start_time?: string         // "HH:MM" 形式（例: "02:00"）
  duration_minutes?: number   // 継続時間（分）
  // once の場合
  start_at?: number           // Unix ms
  end_at?: number             // Unix ms
}
```

---

### ステップ2: `db/schema.ts` をバージョンアップする

ファイル: `src/db/schema.ts`

**重要**: Dexie でテーブルを追加するには `version(N).stores(...)` の N を上げて新しいバージョンを追加します。**既存の version(1) / version(2) は変更しないでください**（本番ユーザーのデータが消えます）。PBI-18 で version 2 を使用済みなので、メンテナンステーブルは version 3 で追加します。

```typescript
import Dexie, { type EntityTable } from 'dexie'
import type { Monitor, Heartbeat, Maintenance } from '@/shared/types'

export class UsmDatabase extends Dexie {
  monitors!: EntityTable<Monitor, 'id'>
  heartbeats!: EntityTable<Heartbeat, 'id'>
  maintenances!: EntityTable<Maintenance, 'id'>

  constructor() {
    super('UptimeServerlessMonitor')
    this.version(1).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
    })
    // version 2: optional `tags` field (PBI-18)
    this.version(2).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
    })
    // version 3: maintenances テーブルを追加
    this.version(3).stores({
      monitors: '++id, name, type, active',
      heartbeats: '++id, monitor_id, time',
      maintenances: '++id',
    })
  }
}
```

**落とし穴:** `version(2).stores()` には version(1) のテーブルも含めて書き直す必要があります。省略すると既存テーブルが削除されます（Dexie の仕様）。

---

### ステップ3: `isInMaintenance` 純粋関数をテスト先行で実装する

ファイル: `tests/unit/maintenance.test.ts` を先に作成:

```typescript
import { describe, it, expect } from 'vitest'
import { isInMaintenance } from '@/background/maintenance'
import type { Maintenance } from '@/shared/types'

describe('isInMaintenance', () => {
  // 日曜(0) 02:00〜04:00 (120分) の recurring メンテナンス
  const recurring: Maintenance = {
    title: '週次メンテ',
    monitor_ids: [],   // 全対象
    type: 'recurring',
    weekdays: [0],     // 日曜
    start_time: '02:00',
    duration_minutes: 120,
  }

  it('日曜 03:00 はメンテナンス期間内', () => {
    // 2026-06-28 (日曜) 03:00 JST
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(true)
  })

  it('月曜 03:00 はメンテナンス期間外', () => {
    const now = new Date('2026-06-29T03:00:00+09:00').getTime()  // 月曜
    expect(isInMaintenance(recurring, 1, now)).toBe(false)
  })

  it('日曜 05:00 は終了後（期間外）', () => {
    const now = new Date('2026-06-28T05:00:00+09:00').getTime()
    expect(isInMaintenance(recurring, 1, now)).toBe(false)
  })

  it('monitor_ids 指定あり: 対象モニター → true', () => {
    const m: Maintenance = { ...recurring, monitor_ids: [42] }
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(m, 42, now)).toBe(true)
  })

  it('monitor_ids 指定あり: 対象外モニター → false', () => {
    const m: Maintenance = { ...recurring, monitor_ids: [42] }
    const now = new Date('2026-06-28T03:00:00+09:00').getTime()
    expect(isInMaintenance(m, 99, now)).toBe(false)
  })

  // 単発メンテナンス
  const once: Maintenance = {
    title: '単発メンテ',
    monitor_ids: [],
    type: 'once',
    start_at: new Date('2026-07-01T10:00:00+09:00').getTime(),
    end_at:   new Date('2026-07-01T12:00:00+09:00').getTime(),
  }

  it('単発: 期間中 → true', () => {
    const now = new Date('2026-07-01T11:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(true)
  })

  it('単発: 開始前 → false', () => {
    const now = new Date('2026-07-01T09:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(false)
  })

  it('単発: 終了後 → false', () => {
    const now = new Date('2026-07-01T13:00:00+09:00').getTime()
    expect(isInMaintenance(once, 1, now)).toBe(false)
  })
})
```

テストが **Red（失敗）** になることを `make test` で確認してから実装に進む（TDD）。

ファイル: `src/background/maintenance.ts` を新規作成:

```typescript
import type { Maintenance } from '@/shared/types'

export function isInMaintenance(
  maintenance: Maintenance,
  monitorId: number,
  now: number
): boolean {
  // monitor_ids が空でない場合、対象モニターかチェック
  if (maintenance.monitor_ids.length > 0 && !maintenance.monitor_ids.includes(monitorId)) {
    return false
  }

  if (maintenance.type === 'once') {
    return now >= (maintenance.start_at ?? 0) && now < (maintenance.end_at ?? 0)
  }

  // recurring
  const d = new Date(now)
  const weekday = d.getDay()  // 0=日, 1=月, ...
  if (!maintenance.weekdays?.includes(weekday)) return false

  const [startH, startM] = (maintenance.start_time ?? '00:00').split(':').map(Number)
  const startMinutes = startH * 60 + startM
  const nowMinutes = d.getHours() * 60 + d.getMinutes()
  const endMinutes = startMinutes + (maintenance.duration_minutes ?? 0)

  return nowMinutes >= startMinutes && nowMinutes < endMinutes
}
```

**注意:** `new Date(now)` はブラウザのローカルタイムゾーンで動作します。Service Worker（Chrome拡張）はシステムのタイムゾーンを使います。テストで `new Date('...+09:00')` のようにタイムゾーン指定すれば、テスト環境（UTC）でも正しく動作します。本番環境（ユーザーのPC）でも問題ありませんが、タイムゾーンをまたぐユーザーが使う場合は将来的にタイムゾーン設定が必要になるかもしれません（今は範囲外）。

---

### ステップ4: `background/index.ts` の通知前にチェックを追加する

ファイル: `src/background/index.ts`

```typescript
import { isInMaintenance } from './maintenance'

// notifyIfChanged 関数の先頭に追加
async function notifyIfChanged(monitor: Monitor, newStatus: 0 | 1, settings: AppSettings): Promise<void> {
  // メンテナンス中は通知を抑制する（heartbeatは記録済み）
  const maintenances = await db.maintenances.toArray()
  const now = Date.now()
  const inMaintenance = maintenances.some(m => isInMaintenance(m, monitor.id!, now))
  if (inMaintenance) return

  // ... 既存の通知ロジック（変更なし）...
}
```

---

### ステップ5: UI（MaintenancePanel.vue）を追加する

ファイル: `src/dashboard/components/MaintenancePanel.vue` を新規作成

UIの詳細は実装者に委ねますが、最低限以下を含めること:

```
[ タイトル入力 ]
[ タイプ: 繰り返し / 単発 ]

繰り返しの場合:
  [ 曜日チェックボックス: 日 月 火 水 木 金 土 ]
  [ 開始時間: HH:MM 入力 ]
  [ 継続時間: 分 入力 ]

単発の場合:
  [ 開始日時: datetime-local 入力 ]
  [ 終了日時: datetime-local 入力 ]

[ 対象モニター: 全て / 選択 ]
[ 追加ボタン ]
```

`SettingsPanel.vue` に `<MaintenancePanel />` をタブとして追加するか、直接インラインで追加する。

**`datetime-local` の値を Unix ms に変換:**

```typescript
const startAt = new Date(startAtStr).getTime()  // startAtStr = "2026-07-01T10:00"
```

---

## Definition of Done
- [x] 単体テスト全パス
- [x] 既存テスト全パス（PBI-18 関連の cleanup.test.ts 既存失敗を除く）
- [x] メンテナンス設定UIからrecurring/once両方設定できる
- [x] メンテナンス期間中に通知が抑制される
