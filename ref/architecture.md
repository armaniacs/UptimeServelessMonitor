# Architecture Overview

**Uptime Serverless Monitor (USM)** is a Chrome Extension (Manifest V3) that runs uptime monitoring entirely in the browser via a Service Worker — no server required.

## High-Level Structure

```
Chrome Extension (MV3)
├── Service Worker (background)   — monitoring engine, alarms, notifications
├── Dashboard (Vue 3 SPA)         — monitor management, charts, settings
└── Status Page (Vue 3 SPA)       — public-facing read-only status page
```

## Technology Stack

| Layer | Technology |
|---|---|
| Extension | Chrome MV3 / Service Worker |
| Frontend | Vue 3 + Tailwind CSS v4 |
| Build | Vite 6 + `@crxjs/vite-plugin` |
| Database | Dexie (IndexedDB wrapper) |
| Charts | Chart.js + chartjs-adapter-date-fns |
| Tests | Vitest + jsdom + fake-indexeddb |
| Language | TypeScript |

## Entry Points

- `src/background/index.ts` — Service Worker (alarm loop, message handlers)
- `src/dashboard/index.html` / `src/dashboard/main.ts` — Dashboard SPA
- `src/status/index.html` / `src/status/main.ts` — Status Page SPA
- `manifest.json` — Extension manifest (permissions, entry points, icons)

## Path Alias

`@` resolves to `src/` throughout the codebase (configured in `vite.config.ts`).

## Build Output

`dist/` — produced by `npm run build` (Vite + crxjs bundles the extension).

## Key Design Decisions

- **Serverless**: All monitoring runs in the browser Service Worker. No backend needed.
- **IndexedDB via Dexie**: Monitors and heartbeats persist locally.
- **Chrome Alarms API**: Fires every 1 minute to trigger monitoring cycles.
- **Optional USH integration**: Heartbeat data can be POSTed to an external Uptime Status Hub (USH) endpoint.
