# Frontend

Two Vue 3 SPAs are bundled as web-accessible extension pages.

## Dashboard (`src/dashboard/`)

Opened when the user clicks the extension toolbar icon. Allows:
- Creating, editing, activating/deactivating monitors
- Viewing heartbeat bars and response time charts
- Configuring app settings (USH, DoH, notifications)
- Managing maintenance windows
- Exporting / importing monitor configs

### Key Files

| File | Purpose |
|---|---|
| `main.ts` | Vue app entry, mounts components |
| `composables/useMonitors.ts` | Reactive monitor list from Dexie |
| `composables/useHeartbeats.ts` | Reactive heartbeat list from Dexie |
| `heartbeat-bar-logic.ts` | Slot/cell computation for heartbeat bar visualization |
| `response-chart-logic.ts` | Chart.js dataset builder for response time chart |
| `stats-logic.ts` | Uptime %, avg response time, etc. |

## Status Page (`src/status/`)

A read-only public-facing status page. Accessible at the extension's web-accessible URL.

### Key Files

| File | Purpose |
|---|---|
| `main.ts` | Vue app entry for status page |

## Shared Logic (`src/shared/`)

| File | Purpose |
|---|---|
| `types.ts` | All TypeScript interfaces and type definitions |
| `hash.ts` | URL → SHA-256 hash with mode support |
| `export.ts` | Build JSON export payload |
| `import.ts` | Parse and validate imported JSON |
| `status-logic.ts` | Derive current status from heartbeat list |
| `tag-filter.ts` | Filter monitors by tag |

## Styling

Tailwind CSS v4 via `@tailwindcss/vite` plugin. No config file needed.
