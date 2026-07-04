# Monitoring Engine

The monitoring engine runs in the Chrome Service Worker (`src/background/`).

## Alarm Cycle

1. `chrome.alarms` fires `"usm-tick"` every **1 minute**
2. On wake (extension reload / Chrome start), runs immediately with a **30-second cooldown** to avoid duplicate runs
3. `runMonitoringCycle()` fetches all active monitors and runs them in parallel via `Promise.allSettled`
4. After each cycle: prune old heartbeats, update the badge

## Monitor Checkers (`src/background/monitor.ts`)

| Monitor Type | Implementation |
|---|---|
| `http` | `fetch()` with cache-busting `_usm=<timestamp>` param; status 200–399 = UP |
| `dns` | DNS-over-HTTPS (DoH) via configurable provider (default: Cloudflare); checks `Status === 0` in JSON response |
| `http-port` | `fetch()` to `http://host:port` with HEAD method; any non-AbortError response = port open (true TCP is not possible in a browser extension) |
| `keyword` | `fetch()` + body text search; supports `keyword_absent` to invert logic |
| `json_query` | `fetch()` + JSON path resolution + exact string comparison of `expected_value` |
| `websocket` | Native `WebSocket` connect; `onopen` = UP, `onerror` = DOWN |
| `push` | No outbound check — receives heartbeats via message passing; timeout = `interval_sec × 2` |

All checkers use a **10-second timeout** (DNS uses 5 seconds), except `push` which is passive.

## Retry Logic (`src/background/retry.ts`)

Failed checks are retried up to **3 attempts** with a **5-second delay** between attempts. Returns the last result if all attempts fail.

## Response Time Threshold

After a successful check (status = 1), if `monitor.max_response_ms > 0` and `ping_ms > max_response_ms`, the result is overridden to status = 0 with a descriptive message.

## Push Monitor (`src/background/push.ts`)

- **Incoming**: `chrome.runtime.onMessage` (from dashboard) and `chrome.runtime.onMessageExternal` (from external pages) handle `{ type: 'push', token: string }` messages
- **Token lookup**: matches `monitor.push_token` against the received token
- **Timeout check**: if latest heartbeat is older than `interval_sec × 2` ms, records a DOWN heartbeat and notifies

## Notification Logic (`src/background/index.ts`, `src/background/notification.ts`)

Notifications fire when:
- Status transitions DOWN→UP (recovery) — if `notify_on_recovery` is enabled
- Status transitions UP→DOWN (new outage)
- Status stays DOWN — re-alerts after `notify_re_alert_minutes` (0 = every check)

Notifications are suppressed during active maintenance windows.

`lastNotifiedAt` is tracked in `chrome.storage.session` per monitor.

## USH Reporting (`src/background/reporter.ts`)

If `settings.ush` is configured, each heartbeat is POSTed to `{endpoint}/v1/report`:

```json
{
  "schema": "1",
  "probe_type": "usm",
  "timestamp": 1234567890,
  "monitors": [{
    "url_hash": "<sha256>",
    "hash_mode": "path|fqdn|domain",
    "monitor_type": "http",
    "status": 1,
    "ping_ms": 42,
    "message": "200"
  }]
}
```

USH send failures are silently ignored (do not affect monitoring).

## URL Hashing (`src/shared/hash.ts`)

SHA-256 hash of the URL, with three modes:
- `path` — full URL as-is
- `fqdn` — hostname only (e.g., `sub.example.com`)
- `domain` — last two labels only (e.g., `example.com`)

## Badge (`src/background/badge.ts`)

Shows count of currently-DOWN monitors in red. Cleared when all monitors are UP.
