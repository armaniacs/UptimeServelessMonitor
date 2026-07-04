# PBI-20: USP設定インポート

## ユーザーストーリー
**USMユーザーとして**、`usm-config.json` をインポートしてモニター設定を一括復元・移行したい、なぜなら **Chromeを再インストールしたときや別PCへの移行時にモニター設定を手動で再登録したくないから**

## ビジネス価値
- PBI-07のエクスポートと対になる機能で、設定の完全なポータビリティを実現する
- バックアップ→リストアのフローが完成する

---

## BDD受け入れシナリオ

```gherkin
Scenario: usm-config.json をインポートしてモニターを復元する
  Given usm-config.json に3件のモニター設定が含まれている
  When  ユーザーが設定パネルの「インポート」ボタンを押してファイルを選択する
  Then  3件のモニターがDBに追加される
  And   既存モニターは削除されない（マージ）

Scenario: 不正なJSONファイルをインポートしようとする
  Given 壊れたJSONファイルを選択する
  When  インポートを実行する
  Then  エラーメッセージ「無効なファイルです」が表示される
  And   既存データは変更されない

Scenario: スキーマバージョンが異なるファイルをインポートする
  Given schema バージョン "2" のファイルをインポートしようとする
  When  現在のUSMが schema "1" しか対応していない
  Then  警告が表示されてインポートをキャンセルできる
```

---

## 受け入れ基準
- [ ] `SettingsPanel.vue` に「インポート」ボタン（ファイル選択）を追加する
- [ ] `<input type="file" accept=".json">` でファイルを選択し `FileReader` で読み込む
- [ ] `src/shared/import.ts` に `parseImportJson(json)` を実装する（バリデーション含む）
- [ ] インポート時は既存モニターを削除せず追加（マージ）する
- [ ] `schema` フィールドのバージョン不一致時は警告ダイアログを表示する
- [ ] インポート後に即時チェック（`run-now`）を送信する

## テスト戦略
### 単体テスト（`tests/unit/import.test.ts`）
- 正常な usm-config.json → モニター配列を返す
- `schema` フィールドなし → バリデーションエラー
- `monitors` フィールドなし → バリデーションエラー
- 不正JSON文字列 → パースエラー
- USH設定含む → USH設定も返す

## 技術的考慮事項
- エクスポート形式: `{ schema: '1', ush?: UshConfig, monitors: Omit<Monitor, 'id'>[] }`
- インポート時はモニターの `id` を無視して新規 `add` する
- USH設定も含まれている場合はユーザーに上書き確認を取る

## 実装手順
1. `src/shared/import.ts`: `parseImportJson()` 実装
2. `tests/unit/import.test.ts`: 単体テスト（先書き）
3. `SettingsPanel.vue`: インポートボタン + ファイル読み込み + 確認ダイアログ
4. `useMonitors`: インポート用に複数モニター一括追加メソッド追加

## Definition of Done
- [ ] 単体テスト全パス
- [ ] 既存テスト全パス
- [ ] エクスポートしたファイルをインポートしてモニターが復元される
- [ ] 既存モニターが消えないことを確認
