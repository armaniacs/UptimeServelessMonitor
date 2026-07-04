.PHONY: build test test-watch dev clean help

## デフォルト
all: build

## Chrome拡張をビルドして dist/ に出力
build:
	npx vite build

## ウォッチモードでビルド（開発中に自動再ビルド）
dev:
	npx vite build --watch

## テストを1回実行
test:
	npx vitest run

## テストをウォッチモードで実行
test-watch:
	npx vitest

## dist/ を削除
clean:
	rm -rf dist

## このヘルプを表示
help:
	@echo "使用可能なターゲット:"
	@echo "  make build       Chrome拡張をビルド（dist/）"
	@echo "  make dev         ウォッチモードでビルド"
	@echo "  make test        テストを1回実行"
	@echo "  make test-watch  テストをウォッチモードで実行"
	@echo "  make clean       dist/ を削除"
