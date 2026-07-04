# PBI-39: HTTP-PORT モニターの URL バリデーション強化

## 背景

HTTP-PORT モニターでパスを含む URL（例: `secure.sakura.ad.jp/cloud/zone/tk1v/api/cloud/1.1/`）が入力された場合、`parseHostPort()` が正しく解析できず、監視が失敗する。

## 問題

- HTTP-PORT モニターは `host:port` 形式のみ対応している
- パスを含む URL が入力されると、`parseHostPort()` が不正な URL を生成する
- ユーザーはエラーメッセージがなく、なぜ監視が失敗するのか理解できない

## 解決策

1. `AddMonitorModal.vue` の `submit()` 関数で、`http-port` タイプの場合に URL に `/` が含まれているかチェック
2. 含まれている場合は、明確なエラーメッセージを表示
3. i18n 対応（日本語・英語）

## 受け入れ基準

- [x] `http-port` タイプでパスを含む URL を入力した場合、エラーメッセージが表示される
- [x] エラーメッセージは日本語・英語の両方で提供される
- [x] `host:port` 形式の URL は正常に送信される
- [x] テストが追加され、パスする

## 実装内容

### バリデーションロジック

```typescript
if (type.value === 'http-port' && url.value.includes('/')) {
  error.value = t('addMonitor_error_httpPortNoPath')
  return
}
```

### エラーメッセージ

- 日本語: "HTTP-PORT モニターは host:port 形式のみ対応しています。パスを含む URL を監視したい場合は、HTTP モニターを使用してください。"
- 英語: "HTTP-PORT monitors only support host:port format. Use HTTP monitor for URLs with paths."

### テスト

- `http-port` タイプでパスを含む URL の場合はバリデーションエラーを表示する
- `http-port` タイプで `host:port` 形式の URL は正常に送信される

## Definition of Done

- [x] 全受け入れ基準が満たされている
- [x] テストが追加され、パスする
- [x] `pbi/00-pbi-index.md` が更新されている
- [x] コミットされている
