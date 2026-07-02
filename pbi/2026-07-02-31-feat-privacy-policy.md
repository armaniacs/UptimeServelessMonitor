# PBI-31: プライバシーポリシー作成（Chrome Web Store 要件対応）

> **背景**: check-0_5_0 レビュー（Compliance & Privacy Guard）で High 指摘。v1.0 リリース条件。

## ユーザーストーリー

USM ユーザーとして、拡張機能がどのデータを収集・保存・送信するかを明確に理解したい、なぜなら監視対象URL・応答時間・USH APIキー等の機微情報を扱う拡張機能を信頼して使うには透明性が必要だからだ。

## ビジネス価値

- Chrome Web Store のデベロッパー契約が求める開示義務を満たし、公開・審査通過を可能にする
- ユーザーの信頼を獲得し、`storage` パーミッションの必要性を明確に説明できる

---

## BDD 受け入れシナリオ

```gherkin
Scenario: プライバシーポリシーがリポジトリルートに存在する
  Given リポジトリを確認する
  When  ルートディレクトリを確認する
  Then  PRIVACY.md が存在する
  And   収集データの種類（監視URL、応答時間、ステータス、USH APIキー）が明記されている
  And   データの保存場所（ローカル OPFS / chrome.storage）が明記されている
  And   外部送信の有無と条件（USH レポート機能）が明記されている

Scenario: manifest.json の storage パーミッション説明から参照できる
  Given Chrome Web Store の公開情報を確認する
  When  拡張の説明文または store listing を確認する
  Then  PRIVACY.md へのリンクまたは要約が含まれている
```

## 受け入れ基準

- [x] `PRIVACY.md` がリポジトリルートに作成されている
- [x] 収集データ項目（監視対象URL、応答時間、ステータス、タグ、USH APIキー、push_token）を列挙
- [x] 各データの保存場所（OPFS SQLite / chrome.storage.local / chrome.storage.session）を明記
- [x] 外部送信の有無（USH レポート送信時のみ、SHA-256ハッシュ化された形での送信であること）を明記
- [x] データの削除方法（拡張アンインストール時の挙動、手動エクスポート/削除機能への言及）を明記
- [x] Chrome Web Store 提出用の要約文または該当セクションへのリンクを用意

## テスト戦略（t_wadaスタイル）

このPBIはドキュメント作成が中心のため自動テストは最小限。

### 単体テスト
- 該当なし（ドキュメントPBI）

### 検証
- チェックリストベースでの人手レビュー（Chrome Web Store のプライバシー要件チェックリストと照合）

## 実装アプローチ

- `src/shared/hash.ts`（USH用SHA-256ハッシュ）、`src/background/reporter.ts`（USHレポート送信）の実装を読み、実際に送信されるデータを正確に記述する
- `[[project-externally-connectable]]` の内容（Push機能のための `<all_urls>` 設計）もプライバシー観点で説明に含める

## 見積もり

⭐（小、半日）

## 技術的考慮事項

- 依存関係: なし
- 実装ではなくドキュメント作成が中心

## 実装者向け注記

### 現状コードの確認

```bash
ls PRIVACY.md 2>&1  # 存在しないことを確認済み
cat src/background/reporter.ts  # USH送信時に実際に送られるデータを確認
cat src/shared/hash.ts  # ハッシュ化対象を確認
```

### 実装手順

1. `src/background/reporter.ts` を読み、USH に送信される実データ（ハッシュ化済みURL、ステータスのみで生URLは送らないこと等）を正確に把握する
2. 収集データの一覧表を作成（項目・保存場所・外部送信有無）
3. `PRIVACY.md` を作成
4. `manifest.json` の説明文または `README.md` からリンクする

### 落とし穴

- USH に送信されるデータが「本当にハッシュ化されたURLのみ」か実装を確認せずに書かない。実装と記述が食い違うと逆に信頼を損なう
- push_token や USH api_key はエクスポート時にマスクされるようになった（PBI対応済み）が、DB自体には平文で保存されている点も正直に記載する

## Definition of Done

- [x] `PRIVACY.md` が作成され実装内容と一致している
- [x] レビュー完了（実データフローとの整合性確認）
- [x] `pbi/00-pbi-index.md` 更新済み
