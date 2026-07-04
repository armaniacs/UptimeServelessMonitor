# PBI-35: HTTP Port モニターの IPv6 アドレス解析を修正

## 背景

PBI-30 で TCP モニターを http-port にリネームした際、コードレビューで `src/background/index.ts` の `host:port` 分割処理が IPv6 に対応していないことが判明した。

## 問題

現在の実装は `monitor.url.split(':')` でホストとポートを分離している:

```ts
const [host, portStr] = monitor.url.split(':')
const port = parseInt(portStr ?? '80', 10)
checker = () => checkHttpPort(host, port, 10_000)
```

この実装は以下の IPv6 形式で破綻する:

- `[::1]:8080` → host=`[`, port=`80` → 無効な URL
- `2001:db8::1` → host=`2001`, port=`NaN` → 無効
- `[2001:db8::1]`（ポートなし） → host=`[2001`, port=`db8` → 無効

ブラウザ拡張内の `fetch` は生の IPv6 アドレスを URL に含める場合、RFC 3986 に従って `[` `]` で囲む必要がある。

## 目標

HTTP Port モニターが IPv4・IPv6 の両方で正しく `host` と `port` を解析し、`checkHttpPort` / `fetch` に渡す URL を正しく構築できるようにする。

## 受け入れ基準

- [x] `[::1]:8080` を URL に持つ http-port モニターが `checkHttpPort('::1', 8080, ...)` を呼ぶ
- [x] `[2001:db8::1]`（ポートなし）を URL に持つモニターが `checkHttpPort('2001:db8::1', 80, ...)` を呼ぶ
- [x] `192.168.1.1:8080` のような IPv4 は従来通り動作する
- [x] `example.com:8080` のようなホスト名も従来通り動作する
- [x] `fetch` に渡される URL は IPv6 の場合 `http://[host]:port` の形式になる

## 実装方針

1. `src/background/index.ts` の `http-port` ディスパッチで、URL 末尾から `lastIndexOf(':')` を使うか、`URL` / `new URL('http://' + url)` を利用してホスト・ポートを分離
2. IPv6 ホストはブラケット付きで保持し、`checkHttpPort` 内または呼び出し側で `http://[host]:port` を構築
3. `checkHttpPort` の引数を `(host: string, port: number, timeoutMs)` のまま維持し、host にはブラケットなしの生アドレスを渡す

## テスト方針

- `tests/unit/background-index.test.ts` に IPv6 テストケースを追加
- `tests/unit/http-port.test.ts` に `fetch` URL 形式の検証を追加

## BDD 受け入れシナリオ

```gherkin
Scenario: IPv6 アドレスとポートを持つ HTTP Port モニターを監視する
  Given IPv6 アドレス `[::1]:8080` を URL に持つ http-port モニターがある
  When 監視サイクルが実行される
  Then `checkHttpPort('::1', 8080, 10000)` が呼ばれる
  And `fetch` には `http://[::1]:8080` が渡される

Scenario: ポートを省略した IPv6 アドレスの HTTP Port モニターを監視する
  Given IPv6 アドレス `[2001:db8::1]` を URL に持つ http-port モニターがある
  When 監視サイクルが実行される
  Then `checkHttpPort('2001:db8::1', 80, 10000)` が呼ばれる
  And `fetch` には `http://[2001:db8::1]` が渡される

Scenario: IPv4 アドレスの HTTP Port モニターは従来通り動作する
  Given IPv4 アドレス `192.168.1.1:8080` を URL に持つ http-port モニターがある
  When 監視サイクルが実行される
  Then `checkHttpPort('192.168.1.1', 8080, 10000)` が呼ばれる
```

## Definition of Done

- [x] 全BDDシナリオが自動テストとして実装されパスする
- [x] 既存の http-port / IPv4 / ホスト名テストが引き続きパスする
- [x] コードレビュー完了
- [x] `pbi/00-pbi-index.md` 更新済み

## 実装メモ

- ホスト・ポート解析ロジック（`src/background/index.ts` の `parseHostPort()`）と IPv6 URL 構築（`src/background/monitor.ts` の `formatHttpPortUrl()`）は PBI-30 対応時に既に追加済みだった。
- 本 PBI では受け入れ基準を満たすテストケースを追加し、動作を検証した。
