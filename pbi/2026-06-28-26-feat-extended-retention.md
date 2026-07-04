# PBI-26: heartbeats 拡張保持モード（1日/1週間段階集約・15ヶ月保持）と保持ポリシー選択UI

## ユーザーストーリー

USM ユーザーとして、データ保持ポリシーを「コンパクト（90日削除）」か「拡張（15ヶ月段階集約）」から選べるようにしてほしい。なぜなら、長期トレンドを見たいユーザーと、ストレージを節約したいユーザーで最適な設定が異なるからだ。

## ビジネス価値

- 長期ユーザーが 90日超のデータを失わずに済む（1年間・15ヶ月のトレンド分析が可能）
- ストレージを優先するユーザーは従来通り 90日で削除できる
- 4段階の集約により最大 **99.9% のストレージ削減**（生データ比）で長期データを保持

---

## データ保持ポリシー設計

### compact モード（既存動作・変更なし）

| 期間 | テーブル | 粒度 |
|------|---------|------|
| ≤ 7日 | `heartbeats` | 生データ（≈1分） |
| 7日〜90日 | `heartbeats_hourly` | 1時間集約 |
| 90日超 | — | 削除 |

### extended モード（新規・デフォルト）

| 期間 | テーブル | 粒度 |
|------|---------|------|
| ≤ 7日 | `heartbeats` | 生データ（≈1分） |
| 7日〜90日 | `heartbeats_hourly` | 1時間集約 |
| 90日〜15ヶ月 | `heartbeats_daily` | 1日集約 |
| 15ヶ月〜∞ | `heartbeats_weekly` | 1週間集約 |
| ∞超 | — | 削除しない（`heartbeats_weekly` は削除なし） |

> `heartbeats_weekly` には削除上限を設けない。週次データは 1モニター×1週×15ヶ月分でも ≈65行のため実用上問題なし。

---

## BDD 受け入れシナリオ

```gherkin
Scenario: 拡張モードで 90日超のデータが1日粒度に集約される
  Given 保持モードが "extended" に設定されている
  And   heartbeats_hourly に 91日前の時間集約行が存在する
  When  集約ジョブが実行される
  Then  heartbeats_daily に 91日前の日次集約行が生成される
  And   heartbeats_hourly から 90日超の行は削除される

Scenario: 拡張モードで 15ヶ月超の日次データが週次に集約される
  Given 保持モードが "extended" に設定されている
  And   heartbeats_daily に 16ヶ月前の日次行が存在する
  When  集約ジョブが実行される
  Then  heartbeats_weekly に 16ヶ月前の週次集約行が生成される
  And   heartbeats_daily から 15ヶ月超の行は削除される

Scenario: コンパクトモードでは 90日超のデータが削除される（既存動作維持）
  Given 保持モードが "compact" に設定されている
  And   heartbeats_hourly に 91日前の行が存在する
  When  集約ジョブが実行される
  Then  heartbeats_hourly の 91日前の行は削除される
  And   heartbeats_daily / heartbeats_weekly には何も書き込まれない

Scenario: ユーザーが設定画面で保持モードを切り替える
  Given ダッシュボードの設定タブを開いている
  When  「データ保持ポリシー」を "拡張（15ヶ月）" に切り替える
  Then  設定が保存され、次回の集約ジョブから拡張モードで動作する

Scenario: extended モードで heartbeats.query が4テーブルを透過的にマージする
  Given extended モードで各テーブルにデータが分散している
  When  ダッシュボードが 15ヶ月分のグラフを表示する
  Then  生データ・時間集約・日次集約・週次集約が途切れなく結合される
  And   稼働率が up_count / total_count から正しく計算される

Scenario: 冪等性 — 集約ジョブの重複実行で重複行が生成されない
  Given extended モードで集約ジョブが1回実行済み
  When  集約ジョブを再度実行する
  Then  heartbeats_daily / heartbeats_weekly の件数が増えない
```

---

## 受け入れ基準

- [ ] `AppSettings.retention_mode: 'compact' | 'extended'` が追加され、デフォルトは `'extended'`
- [ ] `heartbeats_daily` テーブルが存在し、90日超の `heartbeats_hourly` 行を日次集約できる
- [ ] `heartbeats_weekly` テーブルが存在し、15ヶ月超の `heartbeats_daily` 行を週次集約できる
- [ ] compact モード時は従来通り `heartbeats_hourly` の 90日超を削除し、daily/weekly には触れない
- [ ] extended モード時は daily → weekly の段階集約が冪等（`INSERT OR IGNORE` + `UNIQUE`）
- [ ] `heartbeats.query` が 4テーブルを透過的にマージして `Heartbeat[]` を返す（フロントエンド変更なし）
- [ ] `SettingsPanel.vue` に保持モード選択トグル/ラジオが追加される
- [ ] 既存テスト（153件）が全てグリーンを維持する

---

## テスト戦略（t_wada スタイル）

### E2E テスト（手動）
- extended モードで 90日超・15ヶ月超のデータを直接 INSERT し、集約ジョブ実行後にダッシュボードのグラフが途切れなく表示されることを確認

### 統合テスト
- `tests/unit/extended-retention.test.ts`: in-memory SQLite を使い、compact/extended 両モードの集約ジョブを検証

### 単体テスト（`extended-retention.test.ts` 内）
- `rollupExtended(db, now, 'extended')`: 90日超 hourly → daily 集約
- `rollupExtended(db, now, 'extended')`: 15ヶ月超 daily → weekly 集約
- `rollupExtended(db, now, 'compact')`: daily/weekly に触れないことを確認
- 冪等性（重複実行で件数が増えない）
- `heartbeatsQuery` の 4テーブル UNION（compact は 2テーブル、extended は 4テーブル）
- avg_ping_ms / up_count / total_count の集計精度
- 境界値: ちょうど 90日前・15ヶ月前のデータがどちらに属するか

---

## 実装アプローチ

- **Outside-In TDD**: テストファイル作成（RED）→ DDL・ロジック実装（GREEN）→ リファクタリング
- `rollupHeartbeats` を `rollupExtended(db, now, mode)` に拡張し、compact 分岐でも既存テストをカバー

---

## 見積もり

13pt（DDL×2 + worker 拡張 + protocol/interface/client 更新 + UNION 拡張 + 設定UI + テスト）

---

## 技術的考慮事項

- **依存**: PBI-25（`heartbeats_hourly` 実装済み）完了済み
- **集約ジョブのタイミングについて**: 「深夜帯に実行すべき」「`requestIdleCallback` で分割実行すべき」という指摘は本プロジェクトには当てはまらない。理由は以下の通り：
  - 集約ジョブは Service Worker 内で実行されるため、メインスレッド（UI）と完全に分離されており、ユーザー操作への影響はゼロ
  - `chrome.alarms` は監視サイクル自体で既に使用済み。集約ジョブはそのサイクル末尾に乗るだけで十分
  - SQLite の書き込みは数ミリ秒程度であり「重い処理」に該当しない
  - `requestIdleCallback` は Service Worker のグローバルスコープに存在しないため呼び出し不可
  - これらの問題は SW + SQLite（Dedicated Worker）アーキテクチャによって設計レベルで解決済み
- **週の開始**: `(time / WEEK) * WEEK` は UTC 木曜始まり（Unix epoch が木曜のため）。グラフはタイムスタンプベースなので表示上は問題ないが注記が必要
- **`heartbeats_weekly` の削除上限**: 設けない（65行/モニター程度）
- **compact モードへのダウングレード**: daily/weekly に既存データが残るが集約ジョブで触れなくなるだけ（削除は行わない。データ損失を防ぐ）

---

## 実装者向け注記

### 既実装確認（着手前に実行すること）

```bash
grep -rn "daily\|weekly\|retention_mode\|extended\|compact" src/
```

→ PBI-26 作成時点で未実装を確認済み。

### 新規テーブル DDL

```sql
-- heartbeats_daily
CREATE TABLE IF NOT EXISTS heartbeats_daily (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL,
  day         INTEGER NOT NULL,   -- UTC 日開始 (Unix ms, % 86400000 = 0)
  avg_ping_ms REAL    NOT NULL,
  up_count    INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  UNIQUE (monitor_id, day)
);
CREATE INDEX IF NOT EXISTS idx_hd_monitor_day ON heartbeats_daily (monitor_id, day);

-- heartbeats_weekly
CREATE TABLE IF NOT EXISTS heartbeats_weekly (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL,
  week        INTEGER NOT NULL,   -- UTC 週開始 (Unix ms, % 604800000 = 0)
  avg_ping_ms REAL    NOT NULL,
  up_count    INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  UNIQUE (monitor_id, week)
);
CREATE INDEX IF NOT EXISTS idx_hw_monitor_week ON heartbeats_weekly (monitor_id, week);
```

### 集約ジョブ SQL（extended モード追加分）

```sql
-- Step4: 90日超の heartbeats_hourly → heartbeats_daily（INSERT OR IGNORE で冪等）
INSERT OR IGNORE INTO heartbeats_daily (monitor_id, day, avg_ping_ms, up_count, total_count)
SELECT
  monitor_id,
  (hour / 86400000) * 86400000 AS day,
  AVG(avg_ping_ms)              AS avg_ping_ms,
  SUM(up_count)                 AS up_count,
  SUM(total_count)              AS total_count
FROM heartbeats_hourly
WHERE hour < ?   -- cutoff90d = now - 90 days
GROUP BY monitor_id, day;

-- Step5: 集約済みの hourly を削除（既存の compact Step3 を extended 用に移動）
DELETE FROM heartbeats_hourly WHERE hour < ?;  -- 同じ cutoff90d

-- Step6: 15ヶ月超の heartbeats_daily → heartbeats_weekly
INSERT OR IGNORE INTO heartbeats_weekly (monitor_id, week, avg_ping_ms, up_count, total_count)
SELECT
  monitor_id,
  (day / 604800000) * 604800000 AS week,
  AVG(avg_ping_ms)               AS avg_ping_ms,
  SUM(up_count)                  AS up_count,
  SUM(total_count)               AS total_count
FROM heartbeats_daily
WHERE day < ?   -- cutoff15m = now - 15 * 30 * 24 * 3600 * 1000
GROUP BY monitor_id, week;

-- Step7: 集約済みの daily を削除
DELETE FROM heartbeats_daily WHERE day < ?;  -- 同じ cutoff15m
```

### compact モードの挙動変更

現在の `heartbeats.rollup` Step3（`DELETE FROM heartbeats_hourly WHERE hour < cutoff90d`）は compact モードのみに適用する。extended モードでは Step3 を Step5 に置き換える。

### `heartbeats.query` UNION 拡張

compact モード: `heartbeats` + `heartbeats_hourly`（現在の実装を維持）

extended モード:
```sql
-- heartbeats_weekly（最古）
SELECT id, monitor_id,
  CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
  CAST(avg_ping_ms AS INTEGER) AS ping_ms,
  'weekly' AS message, week AS time
FROM heartbeats_weekly WHERE monitor_id = ? AND week >= ?

UNION ALL

-- heartbeats_daily
SELECT id, monitor_id,
  CASE WHEN up_count = total_count THEN 1 ELSE 0 END AS status,
  CAST(avg_ping_ms AS INTEGER) AS ping_ms,
  'daily' AS message, day AS time
FROM heartbeats_daily WHERE monitor_id = ? AND day >= ?

UNION ALL

-- heartbeats_hourly
...（既存）

UNION ALL

-- heartbeats（生データ）
...（既存）
```

### `AppSettings` 変更

```ts
// src/shared/types.ts
export interface AppSettings {
  // ...既存フィールド
  retention_mode: 'compact' | 'extended'
}

export const DEFAULT_SETTINGS: AppSettings = {
  // ...既存
  retention_mode: 'extended',
}
```

### `protocol.ts` 変更

`heartbeats.rollup` リクエストに `mode` を追加:
```ts
| { type: 'heartbeats.rollup'; now: number; mode: 'compact' | 'extended' }
```

### `background/index.ts` 変更

`rollupHeartbeats` 呼び出し時に設定から `mode` を取得して渡す:
```ts
const settings = await getSettings()
await db.heartbeatsRollup(Date.now(), settings.retention_mode)
```

### `SettingsPanel.vue` 追加UI

```html
<label>データ保持ポリシー</label>
<div class="flex gap-4">
  <label>
    <input type="radio" value="extended" v-model="settings.retention_mode" />
    拡張（15ヶ月・推奨）
  </label>
  <label>
    <input type="radio" value="compact" v-model="settings.retention_mode" />
    コンパクト（90日削除）
  </label>
</div>
```

### 落とし穴

- Step4（hourly→daily 集約）は Step5（hourly 削除）より**前**に必ず実行する
- Step6（daily→weekly 集約）は Step7（daily 削除）より**前**に必ず実行する
- compact モードから extended モードへの切り替え後、既存の `heartbeats_hourly` データは次回ジョブで自動的に daily に移行される（追加処理不要）
- `heartbeats.query` の `mode` パラメータは `since` とセットで渡す必要がある（protocol 更新を忘れずに）
- 週の境界が木曜始まりになる点をコメントで明記すること

---

## Definition of Done

- [ ] 全 BDD シナリオが自動テストとして実装されパスする
- [ ] `rollupExtended` の単体テスト（冪等性・境界値・compact/extended 分岐）がグリーン
- [ ] 既存テスト 153 件が全てグリーンを維持
- [ ] `SettingsPanel.vue` に保持モード選択UIが表示される（手動確認）
- [ ] extended モードで 15ヶ月分グラフが途切れなく表示される（手動確認）
- [ ] `ref/data-model.md` に `heartbeats_daily` / `heartbeats_weekly` テーブルを追記
- [ ] コードレビュー完了
