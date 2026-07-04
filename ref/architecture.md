# Architecture Overview

**Uptime Serverless Monitor (USM)** is a Chrome Extension (Manifest V3) that runs uptime monitoring entirely in the browser via a Service Worker — no server required.

## High-Level Structure（PBI-24 以降: SQLite Wasm + OPFS）

PBI-23 スパイク（2026-06-27）で Service Worker から OPFS に直接アクセスできないことが判明。
PBI-24 では以下のアーキテクチャに移行する（Chrome 109+）：

```
Chrome Extension (MV3)
├── Service Worker          — 監視エンジン。DB操作は Offscreen 経由
│       ↓ chrome.runtime.sendMessage
├── Offscreen Document      — chrome.offscreen API。Worker を生成する唯一の場所
│       ↓ new Worker()
│   └── Dedicated Worker   — createSyncAccessHandle が使える
│           @subframe7536/sqlite-wasm + OPFSCoopSyncVFS
│                ↓ OPFS
│           usm.sqlite（永続 SQLite DB）
├── Dashboard (Vue 3 SPA)  — SW 経由でデータ取得（Dexie への直接アクセスは廃止）
└── Status Page (Vue 3 SPA)— 同上
```

> **制約**: Offscreen Document は Chrome 109+ 専用。Firefox / Safari 非対応。

## Technology Stack

| Layer | Technology |
|---|---|
| Extension | Chrome MV3 / Service Worker |
| Frontend | Vue 3 + Tailwind CSS v4 |
| Build | Vite 6 + `@crxjs/vite-plugin` |
| Database（PBI-24〜） | `@subframe7536/sqlite-wasm` + OPFSCoopSyncVFS via Offscreen+Worker |
| Charts | Chart.js + chartjs-adapter-date-fns |
| Tests | Vitest + jsdom + fake-indexeddb |
| Language | TypeScript |

## Entry Points

- `src/background/index.ts` — Service Worker (alarm loop, message handlers)
- `src/dashboard/index.html` / `src/dashboard/main.ts` — Dashboard SPA
- `src/status/index.html` / `src/status/main.ts` — Status Page SPA
- `src/offscreen/index.html` / `src/offscreen/main.ts` — Offscreen Document（PBI-24〜）
- `manifest.json` — Extension manifest (permissions, entry points, icons)

## Path Alias

`@` resolves to `src/` throughout the codebase (configured in `vite.config.ts`).

## Build Output

`dist/` — produced by `npm run build` (Vite + crxjs bundles the extension).

## Key Design Decisions

- **Serverless**: All monitoring runs in the browser Service Worker. No backend needed.
- **SQLite Wasm via Offscreen（実装済み）**: OPFS への書き込みは Dedicated Worker のみ可能なため、Offscreen Document を仲介層として使用。ダッシュボードは SW 経由でデータを取得。
- **Chrome Alarms API**: Fires every 1 minute to trigger monitoring cycles.
- **Optional USH integration**: Heartbeat data can be POSTed to an external Uptime Status Hub (USH) endpoint.
