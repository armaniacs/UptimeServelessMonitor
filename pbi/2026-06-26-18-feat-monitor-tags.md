# PBI-18: モニターのタグ・グルーピング

## ユーザーストーリー
**USMユーザーとして**、複数のモニターをタグで分類・フィルタリングしたい、なぜなら **監視対象が増えてきたときにカテゴリ（本番/開発/外部サービス等）で整理して見やすくしたいから**

## ビジネス価値
- モニター数が増えても一覧が整理され見通しが良くなる
- Uptime Kumaの「Group」タイプ相当の整理機能

---

## BDD受け入れシナリオ

```gherkin
Scenario: モニターにタグを付ける
  Given モニター登録・編集画面を開いている
  When  ユーザーが "production" タグを入力して追加する
  Then  モニターカードに "production" タグが表示される

Scenario: タグでフィルタリングする
  Given "production" タグのモニターが2件、"staging" タグが1件ある
  When  ユーザーが "production" タグを選択してフィルタリングする
  Then  "production" タグのモニター2件のみ表示される

Scenario: タグなしでは全件表示
  Given 複数タグのモニターが混在する
  When  フィルターをクリアする
  Then  全モニターが表示される
```

---

## 受け入れ基準
- [ ] `Monitor` に `tags: string[]`（デフォルト: `[]`）が追加される
- [ ] `AddMonitorModal.vue` / `EditMonitorModal.vue` にタグ入力UI（カンマ区切りまたは Enter で追加）を追加する
- [ ] `MonitorCard.vue` にタグバッジを表示する
- [ ] `MonitorList.vue` にタグフィルターUIを追加する（アクティブタグ選択でフィルタリング）
- [ ] DBスキーマのバージョンアップ（tags フィールド追加）

## テスト戦略
### 単体テスト
- タグフィルタリングロジック（純粋関数）: タグ一致・全件・空タグ

## 技術的考慮事項
- `tags` は IndexedDB に JSON 配列として保存（Dexie は配列フィールドをそのまま保存可能）
- タグのインデックスは不要（フィルタはJS側でメモリ内フィルタリング）
- DB version up が必要（`tags` フィールド追加。既存レコードは `[]` として扱われる）

## 実装手順
1. `types.ts`: `Monitor` に `tags: string[]` 追加
2. `db/schema.ts`: version up
3. タグフィルタロジックを純粋関数で実装・テスト
4. `AddMonitorModal.vue` / `EditMonitorModal.vue`: タグ入力UI追加
5. `MonitorCard.vue`: タグバッジ表示
6. `MonitorList.vue`: タグフィルターUI追加

## Definition of Done
- [ ] 単体テスト全パス（フィルタリングロジック）
- [ ] 既存テスト全パス
- [ ] タグを付けてフィルタリングできることを手動確認
