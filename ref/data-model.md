# Data Model

Data is stored in SQLite (OPFS) via `@subframe7536/sqlite-wasm` in a Dedicated Worker inside an Offscreen Document. Dexie/IndexedDB is retained only as migration source.

## Database

`usm.sqlite` (OPFS, accessed via `src/offscreen/worker.ts`)

## Tables

### `monitors`

Indexed on: `++id`, `name`, `type`, `active`

```ts
interface Monitor {
  id?: number
  name: string
  type: MonitorType       // 'http' | 'dns' | 'http-port' | 'keyword' | 'json_query' | 'websocket' | 'push'
  url: string
  hash_mode: HashMode     // 'path' | 'fqdn' | 'domain'
  interval_sec: number
  active: boolean
  max_response_ms?: number  // 0 or undefined = no limit
  keyword?: string          // keyword / json_query types
  keyword_absent?: boolean  // true = UP when keyword is absent
  json_path?: string        // json_query type
  expected_value?: string   // json_query type
  tags?: string[]
  push_token?: string       // push type only
}
```

### `heartbeats`

Indexed on: `++id`, `monitor_id`, `time`

```ts
interface Heartbeat {
  id?: number
  monitor_id: number
  status: 0 | 1       // 0 = DOWN, 1 = UP
  ping_ms: number
  message: string
  time: number        // Unix ms
}
```

### `heartbeats_hourly`

Hourly aggregates for data older than 7 days. Indexed on `(monitor_id, hour)`.

```sql
CREATE TABLE heartbeats_hourly (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL,
  hour        INTEGER NOT NULL,   -- UTC hour start (Unix ms, % 3600000 = 0)
  avg_ping_ms REAL    NOT NULL,
  up_count    INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  UNIQUE (monitor_id, hour)
)
```

`heartbeats.query` returns a merged view: raw rows (≤7d) + hourly rows (>7d), both normalized to `Heartbeat` shape (`status` derived from `up_count = total_count`).

### `maintenances`

Indexed on: `++id`

```ts
interface Maintenance {
  id?: number
  title: string
  monitor_ids: number[]   // empty = all monitors
  type: 'recurring' | 'once'
  // recurring fields
  weekdays?: number[]         // 0=Sun, 1=Mon, ... 6=Sat
  start_time?: string         // "HH:MM"
  duration_minutes?: number
  // once fields
  start_at?: number           // Unix ms
  end_at?: number             // Unix ms
}
```

## App Settings

Stored in `chrome.storage.local` under key `"settings"`. Not in IndexedDB.

```ts
interface AppSettings {
  ush?: UshConfig             // optional USH integration
  doh_provider: string        // default: cloudflare-dns.com/dns-query
  doh_enabled: boolean
  notify_re_alert_minutes: number   // 0 = notify every time
  notify_on_recovery: boolean
}
```

## Schema Migrations

| Version | Change |
|---|---|
| 1 | Initial: `monitors`, `heartbeats` |
| 2 | Non-indexed `tags` field added to monitors (no schema change needed) |
| 3 | Added `maintenances` table |

## Data Migrations

| PBI | Change |
|---|---|
| PBI-30 | Monitor type `'tcp'` renamed to `'http-port'`. Existing rows are updated via `db.tcpRename` at startup; Dexie→SQLite migration and USP import also normalize legacy values. |

## Data Retention (PBI-25)

`db.heartbeatsRollup()` runs after each monitoring cycle via `src/background/index.ts`:

| Period | Table | Granularity | Action |
|--------|-------|-------------|--------|
| ≤ 7 days | `heartbeats` | per-check (~1 min) | kept as raw |
| 7–90 days | `heartbeats_hourly` | 1 hour | aggregated (avg/up/total) |
| > 90 days | — | — | deleted |

Rollup is **idempotent** via `INSERT OR IGNORE` + `UNIQUE(monitor_id, hour)`.
