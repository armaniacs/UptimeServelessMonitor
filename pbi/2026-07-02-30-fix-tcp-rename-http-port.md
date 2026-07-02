# PBI-30: TCP モニターを http-port にリネーム（実態に合わせた名称修正）

> **背景**: check-0_5_0 レビュー（Domain Logic Expert）で High 指摘。`plans/dig-findings.md` の深掘りで理由を「SW 制約」から「ブラウザ環境の限界」に修正。

## ユーザーストーリー

USM ユーザーとして、モニタータイプの名称が実際の動作を正確に表してほしい、なぜなら `tcp` という名称は SSH(22) や MySQL(3306) 等の非 HTTP サービスも監視できると誤解させ、実際には常に DOWN 判定になり信頼を損なうからだ。

## ビジネス価値

- モニタータイプ名と実装の乖離による誤設定・誤診断を防ぐ
- 真の TCP/ICMP 監視が必要なユーザーには [UptimeServelessProbe](https://github.com/yaar/UptimeServelessProbe)（USM のスーパーセット）への導線を示せる

---

## 技術的背景（dig-findings.md より）

`checkTcp` は内部で `fetch('http://${host}:${port}')` を呼んでおり、実際には HTTP プロトコルでの疎通確認である。

- `fetch('http://host:port')` → HTTP でないポートでは `TypeError`
- `new WebSocket('ws://host:port')` → WebSocket サーバーでなければ `onerror`
- ブラウザ環境では `fetch` でも `WebSocket` でも、HTTP 以外の TCP ポート疎通確認は不可能（SW 特有の制約ではない）
- 結論: モニタータイプ名を `http-port` に変更し、UI・型定義・ドキュメントを実態に合わせる。真の TCP/ICMP 監視は USP が担う

## BDD 受け入れシナリオ

```gherkin
Scenario: モニター追加フォームで http-port タイプを選択できる
  Given ダッシュボードのモニター追加モーダルを開いている
  When  モニタータイプ選択で "TCP" だったラベルを確認する
  Then  ラベルが "HTTP Port（HTTP以外のTCPポート監視は非対応）" 等、実態を示す表記になっている
  And   内部の type 値は "http-port" として保存される

Scenario: 既存の tcp タイプモニターが後方互換で動作する
  Given DB に type="tcp" のモニターが既存データとして存在する
  When  拡張が起動しモニタリングサイクルが実行される
  Then  従来通り HTTP fetch ベースでチェックが実行される
  And   type は "http-port" として扱われる（表示上のマイグレーションまたはエイリアス処理）

Scenario: 新規モニター作成時に http-port タイプが保存される
  Given モニター追加モーダルで type "http-port" を選択している
  When  ホスト・ポートを入力して保存する
  Then  DB に type="http-port" で保存される
  And   モニタリングサイクルで正しくチェックされる
```

## 受け入れ基準

- [x] `MonitorType` 型定義から `'tcp'` を `'http-port'` に変更（または追加してエイリアス化）
- [x] UI 上の表示ラベルが実態（HTTP ポート疎通確認）を正確に示す
- [x] 既存 `type="tcp"` のデータが問題なく動作し続ける（マイグレーションまたは実行時エイリアス）
- [x] ドキュメント（CLAUDE.md, ref/*.md）の `tcp` 記述を `http-port` に更新

## テスト戦略（t_wadaスタイル）

### 統合テスト
- モニター追加〜保存〜モニタリングサイクル実行までの一連フロー（`http-port` タイプ）
- 既存 `tcp` タイプデータのマイグレーション/エイリアス動作

### 単体テスト
- `checkTcp`（または改称後の `checkHttpPort`）のロジック自体は変更なし。関数名変更に伴うテスト名更新のみ

## 実装アプローチ

- **後方互換優先**: DB マイグレーションで `type='tcp'` → `type='http-port'` に一括更新するか、読み込み時にエイリアス変換する
- 関数名 `checkTcp` → `checkHttpPort` にリネーム（内部実装ロジックは変更不要）

## 見積もり

⭐（小、半日）

## 技術的考慮事項

- 依存関係: なし
- 破壊的変更を避けるため、DB マイグレーションで一括リネームするのが望ましい（新規 SQLite バージョンで `UPDATE monitors SET type='http-port' WHERE type='tcp'` を実行）

## 実装者向け注記

### 現状コードの確認

```bash
grep -rn "'tcp'" src/ tests/
grep -n "checkTcp" src/background/monitor.ts
```

### 実装手順

1. `src/shared/types.ts` の `MonitorType` を更新
2. `src/background/monitor.ts` の `checkTcp` → `checkHttpPort` にリネーム（呼び出し元も更新）
3. `src/offscreen/worker.ts` のマイグレーション処理に `UPDATE monitors SET type='http-port' WHERE type='tcp'` を追加
4. UI（`AddMonitorModal.vue` 等）のラベル文言を更新
5. `CLAUDE.md`, `ref/*.md` のモニタータイプ表を更新
6. テスト更新

### 落とし穴

- 型リネームだけだと既存ユーザーの DB に残る `type='tcp'` データが未対応になる。マイグレーションを忘れずに
- USH レポート送信時にモニタータイプ名を送っている場合、外部互換性への影響を確認する

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 既存テストが `http-port` 命名で更新されパスする
- [x] CLAUDE.md / ref ドキュメント更新済み
- [x] `pbi/00-pbi-index.md` 更新済み
