nn# PBI-25: heartbeats の段階的集約（生データ7日保持 → 1時間集約90日保持）

## ユーザーストーリー

USM ユーザーとして、長期間（30〜90日）のグラフ・稼働率をスムーズに表示してほしい。なぜなら、監視モニター数が増えると生データが積み上がり、ダッシュボードの読み込みが重くなるからだ。

## ビジネス価値

- ストレージ使用量を最大 **98% 削減**（1モニター×1分×90日 ≈ 13万件 → 7日分1分粒度 + 83日分1時間粒度 ≈ 1.2万件）
- グラフ描画・稼働率計算のデータ転送量が大幅に減り、ダッシュボードの体感速度が向上する
- 90日超も「要約」として残せる設計の土台になる

---

## データ保持ポリシー（設計）

| 期間 | テーブル | 粒度 | 保持内容 |
|------|----------|------|---------|
| 直近 7日 | `heartbeats` | 1チェックごと（≒1分） | 生データ全件 |
| 7日〜90日 | `heartbeats_hourly` | 1時間ごと | avg_ping_ms / up_count / total_count |
| 90日超 | — | 削除 | 不要（要約も削除） |

集約ジョブは **毎監視サイクル後**（`pruneHeartbeats` 呼び出しと同じタイミング）に実行する。新たな alarm は不要。

---

## BDD 受け入れシナリオ

```gherkin
Scenario: 7日を超えた生データが1時間粒度に集約される
  Given heartbeats テーブルに 8日前のデータが1分ごとに存在する
  When  集約ジョブが実行される
  Then  heartbeats_hourly に 8日前の1時間ごとの集計行（avg_ping_ms, up_count, total_count）が生成される
  And   heartbeats テーブルから 7日超の生データは削除される

Scenario: 直近7日の生データは集約されない
  Given heartbeats テーブルに 3日前のデータが1分ごとに存在する
  When  集約ジョブが実行される
  Then  heartbeats テーブルの 3日前データはそのまま残る
  And   heartbeats_hourly に 3日前の行は生成されない

Scenario: 90日超の集約データが削除される
  Given heartbeats_hourly に 91日前の行が存在する
  When  集約ジョブが実行される
  Then  heartbeats_hourly の 91日前の行は削除される

Scenario: ダッシュボードが集約データを含む90日グラフを表示できる
  Given 直近7日は heartbeats（生）、7〜90日は heartbeats_hourly（集約）にデータがある
  When  ダッシュボードで 90日グラフを表示する
  Then  グラフが途切れなく表示される
  And   稼働率が正しく計算される（up_count / total_count ベース）

Scenario: 集約済み期間に生データが存在しない場合はスキップされる
  Given heartbeats_hourly にある時間帯の行がすでに存在する
  When  集約ジョブが再度実行される
  Then  重複行は作成されない（冪等）
```

---

## 受け入れ基準

- [ ] `heartbeats_hourly` テーブルが存在し、7日超の生データを集約できる
- [ ] 集約ジョブが冪等（重複実行しても結果が同じ）
- [ ] 7日以内の生データは集約されず、生データのまま残る
- [ ] 90日超の `heartbeats_hourly` 行は削除される
- [ ] `useHeartbeats` が生データ（7日以内）と集約データ（7〜90日）を結合して返す
- [ ] 稼働率計算（`computeStats`）が集約データの `up_count / total_count` から正しく動く
- [ ] 集約ジョブが既存の `pruneHeartbeats` 呼び出しと同じタイミングで実行される
- [ ] 既存テストが全てグリーンを維持する

---

## テスト戦略（t_wada スタイル）

### E2E テスト（手動）
- 監視モニター1件を8日間動かして生データが蓄積した状態から集約ジョブを実行し、ダッシュボードの90日グラフが正常表示されることを確認

### 統合テスト
- `tests/unit/heartbeat-rollup.test.ts`: in-memory SQLite を使い、集約ジョブ全体（生データ挿入 → ジョブ実行 → heartbeats_hourly 確認 → 生データ削除確認）を検証

### 単体テスト
- `rollupHeartbeats(db, now)` の SQL ロジック
  - 7日境界の前後でデータが分かれること
  - avg_ping_ms / up_count / total_count の計算値が正しいこと
  - 冪等性（INSERT OR IGNORE or INSERT OR REPLACE）
  - 90日超の heartbeats_hourly 行が削除されること
  - monitor_id が存在しない行はスキップされること
- `computeStats` が集約データを受け取った場合の稼働率計算

---

## 実装設計

### 新規テーブル

```sql
CREATE TABLE IF NOT EXISTS heartbeats_hourly (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL,
  hour        INTEGER NOT NULL,   -- 時間の切り捨て (Unix ms, % 3600000 = 0)
  avg_ping_ms REAL    NOT NULL,
  up_count    INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  UNIQUE (monitor_id, hour)       -- 冪等のため
);
CREATE INDEX IF NOT EXISTS idx_hh_monitor_hour ON heartbeats_hourly (monitor_id, hour);
```

### 集約ジョブ SQL（`rollupHeartbeats`）

```sql
-- Step1: 7日超の生データを1時間粒度で集約（INSERT OR IGNORE で冪等）
INSERT OR IGNORE INTO heartbeats_hourly (monitor_id, hour, avg_ping_ms, up_count, total_count)
SELECT
  monitor_id,
  (time / 3600000) * 3600000  AS hour,
  AVG(ping_ms)                AS avg_ping_ms,
  SUM(CASE WHEN status = 1 THEN 1 ELSE 0 END) AS up_count,
  COUNT(*)                    AS total_count
FROM heartbeats
WHERE time < ?   -- cutoff7d = now - 7days
GROUP BY monitor_id, hour;

-- Step2: 集約済みの生データを削除
DELETE FROM heartbeats WHERE time < ?;  -- 同じ cutoff7d

-- Step3: 90日超の集約データを削除
DELETE FROM heartbeats_hourly WHERE hour < ?;  -- cutoff90d = now - 90days
```

### 変更ファイル

```
src/offscreen/worker.ts
  - heartbeats_hourly テーブル作成（getDb 内）
  - rollupHeartbeats ケース追加（DbRequest に追加）
  - heartbeats.prune を rollup → prune の順に変更

src/offscreen/protocol.ts
  - DbRequest に { type: 'heartbeats.rollup'; now: number } 追加

src/db/sqlite-client.ts
  - heartbeatsRollup() メソッド追加

src/db/interface.ts
  - DbInterface に heartbeatsRollup() 追加

src/background/index.ts
  - runMonitoringCycle 内の pruneHeartbeats を heartbeatsRollup に置き換え
    （rollup が prune を内包するため）

src/offscreen/worker.ts（heartbeats.query 修正）
  - 生データ（heartbeats）と集約データ（heartbeats_hourly）を UNION して返す
    （useHeartbeats が透過的に扱えるよう Heartbeat 互換形式で返却）

src/shared/types.ts
  - HourlySummary 型を追加（または Heartbeat に is_hourly フラグ追加）
```

### ダッシュボードの読み替え

`heartbeatsQuery` が返すデータに集約行を混在させる場合、`Heartbeat` 型に `is_hourly?: boolean` と `up_count?: number` / `total_count?: number` を追加し、`computeStats` と `HeartbeatBar` がこれを読む形にする。

あるいは `heartbeatsQuery` 内部で UNION + 正規化（1時間粒度は avg_ping_ms を ping_ms として扱い、status は up_count/total_count から算出）する方がフロントの変更を最小化できる。

---

## 見積もり

13pt（集約 SQL + worker 修正 + protocol 追加 + フロント統合 + テスト）

## 技術的考慮事項

- **依存関係**: PBI-24（SQLite Wasm 移行）完了が前提
- **冪等性**: `INSERT OR IGNORE` + `UNIQUE (monitor_id, hour)` で保証
- **整合性**: Step1（集約） → Step2（生削除）の順序を守ること。逆にすると生データが消えて集約もされないデータが生まれる
- **timezone**: `(time / 3600000) * 3600000` は UTC 時間の切り捨て。ユーザーのローカル時刻とずれるが、グラフ表示は ms timestamp ベースなので問題なし
- **テスト環境**: in-memory SQLite（`useMemoryStorage`）+ `WASM_URL` で既存パターン踏襲

## 実装者向け注記

### 現状コードの確認

```bash
# 集約・集計関連の既実装確認（未実装を確認済み）
grep -rn "hourly\|rollup\|aggregate" src/

# pruneHeartbeats の現在の呼び出し箇所
grep -rn "heartbeatsPrune\|pruneHeartbeats" src/
```

### 実装手順

1. `tests/unit/heartbeat-rollup.test.ts` を作成（RED）
2. `heartbeats_hourly` DDL を `worker.ts` の `getDb()` に追加
3. `protocol.ts` に `heartbeats.rollup` リクエスト型を追加
4. `worker.ts` に `rollupHeartbeats` ハンドラ実装（3ステップ SQL）
5. `interface.ts` / `sqlite-client.ts` に `heartbeatsRollup()` 追加
6. `heartbeats.query` を UNION 対応に変更（集約行を透過的に返す）
7. `background/index.ts` で `heartbeatsPrune()` → `heartbeatsRollup()` に差し替え
8. `computeStats` の稼働率計算が集約行を正しく扱えるか確認

### 落とし穴

- Step1 の INSERT の後に Step2 の DELETE を行う順序を絶対に崩さない
- `AVG(ping_ms)` は `REAL` 型で返るが既存の `ping_ms: number` 型と互換あり（JS では integer/float の区別なし）
- `heartbeats_hourly` の hour は「その時間の開始 ms」なので `time >= hour && time < hour + 3600000` で1時間範囲に相当する
- `INSERT OR IGNORE` は既存行を更新しない。同じ1時間内に追加データが来ても集約行は変わらない（許容誤差として扱う）

---

## Definition of Done

- [ ] 全 BDD シナリオが自動テストとして実装されパスする
- [ ] `rollupHeartbeats` の単体テスト（冪等性・境界値・削除範囲）がグリーン
- [ ] 既存テスト 144 件が全てグリーンを維持
- [ ] ダッシュボードの 90 日グラフが生データ＋集約データで途切れなく表示される（手動確認）
- [ ] `computeStats` の稼働率が集約データ混在時も正確（テストで確認）
- [ ] コードレビュー完了
- [ ] `ref/data-model.md` に `heartbeats_hourly` テーブルを追記
