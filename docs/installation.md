---
layout: default
title: インストール
---

# インストール

## Chrome Web Store から（準備中）

現在、Chrome Web Store 公開を準備中です。公開されたらこのページが更新されます。

## パッケージ化されていない拡張機能からインストール

### 前提条件

- Google Chrome または Chromium ベースブラウザ
- Node.js 18 以上（ソースからビルドする場合）

### 手順

1. リポジトリをクローンまたは [ZIP ダウンロード](https://github.com/yaar/UptimeServelessMonitor/archive/refs/heads/main.zip) して解凍

   ```bash
   git clone https://github.com/yaar/UptimeServelessMonitor.git
   cd UptimeServelessMonitor
   ```

2. 依存関係をインストールしてビルド

   ```bash
   npm install
   make build
   ```

3. Chrome で `chrome://extensions/` を開く

4. 右上の **デベロッパーモード** を ON にする

5. **「パッケージ化されていない拡張機能を読み込む」** をクリック

6. プロジェクト内の `dist/` フォルダを選択

7. 拡張一覧に「Uptime Serverless Monitor」が表示されたら完了

## 拡張アイコンをピン留めする

1. Chrome のツールバーにある拡張アイコン（🧩）をクリック
2. 「Uptime Serverless Monitor」の横にある 📌 ピン アイコンをクリック

これで、ツールバーからダッシュボードを開けるようになります。
