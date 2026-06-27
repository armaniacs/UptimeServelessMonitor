# Data Model

All data is stored in IndexedDB using Dexie (`src/db/schema.ts`, `src/db/index.ts`).

## Database Name

`UptimeServerlessMonitor` (current version: 3)

## Tables

### `monitors`

Indexed on: `++id`, `name`, `type`, `active`

```ts
interface Monitor {
  id?: number
  name: string
  type: MonitorType       // 'http' | 'dns' | 'tcp' | 'keyword' | 'json_query' | 'websocket' | 'push'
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

## Data Retention

`src/db/cleanup.ts` — `pruneHeartbeats()` runs after each monitoring cycle:
- Deletes heartbeats older than **90 days**
- Caps at **100,000 heartbeats per monitor**
