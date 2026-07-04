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
