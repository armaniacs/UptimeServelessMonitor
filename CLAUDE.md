# Uptime Serverless Monitor — Claude Reference

Chrome MV3 extension for browser-based uptime monitoring. No server required.

## Reference Docs

- [Architecture overview](ref/architecture.md) — stack, entry points, key design decisions
- [Data model](ref/data-model.md) — IndexedDB schema (Dexie), AppSettings, retention policy
- [Monitoring engine](ref/monitoring-engine.md) — alarm cycle, all monitor types, retry, notifications, USH reporting
- [Frontend](ref/frontend.md) — Dashboard SPA, Status Page, shared logic
- [Testing](ref/testing.md) — Vitest setup, test structure, patterns

## Quick Reference

```sh
npm run build      # build extension → dist/
npm run dev        # watch mode build
npm test           # run tests (Vitest)
```

- **`@` alias** resolves to `src/`
- **Monitor types**: `http`, `dns`, `http-port`, `keyword`, `json_query`, `websocket`, `push`
- **DB**: SQLite (OPFS via `@subframe7536/sqlite-wasm`) — tables: `monitors`, `heartbeats`, `maintenances` + rollup tables. Dexie は移行ソースのみ。
- **Settings**: `chrome.storage.local` key `"settings"` (not in IndexedDB)
- **Session state**: `chrome.storage.session` — `lastRunAt`, `lastNotifiedAt_<id>`

## SQLite Wasm 移行ロードマップ

| PBI | 状態 | 内容 |
|-----|------|------|
| PBI-23 | ✅ 完了 | スパイク調査。SW での OPFS 直接アクセスは不可と判明 |
| PBI-24 | ✅ 完了 | Offscreen Document + Worker + `@subframe7536/sqlite-wasm` で移行実装 |

**PBI-23 結論**: `@sqlite.org/sqlite-wasm` の全 OPFS VFS は `createSyncAccessHandle`（Dedicated Worker 専用）を必要とするため SW では動作しない。正解アーキテクチャは `SW → Offscreen Document → Dedicated Worker → OPFSCoopSyncVFS`。

**PBI-24 着手時の注意**:
- `@sqlite.org/sqlite-wasm` は削除し `@subframe7536/sqlite-wasm` を使う
- `manifest.json` に `"offscreen"` パーミッションと `"minimum_chrome_version": "109"` 追加済み（PBI-23 後に追加）
- spike コード（`src/spike/`、`tests/spike/`）は PBI-24 完了時に削除する
