---
layout: default
title: 開発
---

# 開発者向けガイド

## 必要環境

- Node.js 18 以上
- npm または pnpm
- Google Chrome

## セットアップ

```bash
git clone https://github.com/yaar/UptimeServelessMonitor.git
cd UptimeServelessMonitor
npm install
```

## コマンド

| コマンド | 説明 |
|----------|------|
| `make dev` | ウォッチモードでビルド |
| `make build` | 本番ビルド（`dist/` に出力） |
| `make test` | テストを 1 回実行 |
| `make test-watch` | テストをウォッチモードで実行 |
| `make clean` | `dist/` を削除 |

## テスト

Vitest を使用しています。IndexedDB は `fake-indexeddb` でモックされています。

```bash
npx vitest run
```

## プロジェクト構造

```
src/
├── background/    # Service Worker（監視エンジン）
├── db/            # IndexedDB スキーマ・クリーンアップ
├── dashboard/     # Vue ダッシュボード
├── shared/        # 型定義・共通ユーティリティ
└── status/        # ローカルステータスページ
```

## 3 リポジトリ構成

Uptime Serverless は以下の独立リポジトリで構成されています。

- **UptimeServelessMonitor**（このリポジトリ）: Chrome 拡張クライアント
- **UptimeServelessHub**: USH サーバー。USM / USP からのレポートを集計
- **UptimeServelessProbe**: USP。Go 製シングルバイナリ Probe daemon

USM からは USH へのレポート送信と、USP 用の設定エクスポートが可能です。

## Chrome 拡張の読み込み

1. `make build` で `dist/` を生成
2. `chrome://extensions/` を開く
3. デベロッパーモードを ON
4. `dist/` を「パッケージ化されていない拡張機能を読み込む」で選択

## コントリビューション

1. Issue または PR で変更を提案
2. `make test` が全てパスすることを確認
3. 変更内容を明記したコミットメッセージを付ける

## ライセンス

MIT
