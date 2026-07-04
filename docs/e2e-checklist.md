# E2E Manual Test Checklist

> Run these tests against a production build (`npm run build`) loaded as an unpacked extension at `chrome://extensions`.

---

## 1. Installation & Setup

- [ ] `npm run build` completes without errors
- [ ] "Load unpacked" from `dist/` succeeds
- [ ] Extension icon appears in Chrome toolbar
- [ ] Service worker starts (click "Inspect" on `chrome://extensions` → Service Worker)
- [ ] Alarm named `monitor-alarm` is registered (Application → Alarms tab in SW devtools)
- [ ] All alarm period is 1 minute

## 2. Monitor CRUD — Basic

- [ ] Dashboard loads with empty state ("No monitors yet")
- [ ] "Add Monitor" button opens the add-monitor dialog
- [ ] **HTTP monitor**: create with URL `https://httpstat.us/200`, interval 1 min
- [ ] Monitor appears in the dashboard list after creation
- [ ] Click monitor row → detail view opens
- [ ] **Edit**: change monitor name, save; name updates in the list
- [ ] **Toggle active**: set monitor inactive; it should pause monitoring (no heartbeat after next cycle)
- [ ] **Delete**: delete the monitor via edit dialog; it disappears from the list
- [ ] Undo delete toast appears; clicking undo restores the monitor

## 3. Monitor CRUD — All Types

- [ ] **DNS monitor**: create with host `example.com`, type `A` record
- [ ] **TCP monitor**: create with host `google.com`, port `443`
- [ ] **Keyword monitor**: create with URL `https://httpstat.us/200`, keyword `200 OK`
- [ ] **JSON Query monitor**: create with URL `https://jsonplaceholder.typicode.com/todos/1`, query `$.title`
- [ ] **WebSocket monitor**: create with URL `wss://echo.websocket.org` (or a local WS server)
- [ ] **Push monitor**: create; verify a push token / URL is displayed for external use
- [ ] Each monitor type row is distinguishable in the list (type badge/label)

## 4. Monitoring Cycle

- [ ] After 1 minute, the alarm fires and monitors are checked
- [ ] Heartbeat bars update in the dashboard for each monitor
- [ ] Response time chart in detail view shows data points
- [ ] Statistics summary (uptime %, avg response time) updates correctly
- [ ] Active monitor shows latest status (UP = green, DOWN = red)
- [ ] Inactive monitor does NOT produce heartbeats

## 5. Notifications

- [ ] Create a monitor pointing to a failing URL: `https://httpstat.us/500`
- [ ] After next cycle, a DOWN notification appears (Chrome notification or in-app)
- [ ] Notification contains monitor name and status code/message
- [ ] Badge counter increments to `1` (or shows DOWN count)
- [ ] Fix the URL to `https://httpstat.us/200`
- [ ] After next cycle, a recovery notification appears (UP)
- [ ] Badge counter clears (shows 0 or no badge)
- [ ] **Re-alert**: set re-alert interval to 5 min; confirm DOWN notification repeats after 5 min if still down
- [ ] **Toggle recovery notifications**: disable in settings; bring monitor down → up → verify no recovery notification

## 6. Maintenance Windows

- [ ] Open maintenance window settings
- [ ] Create a maintenance window with title "Test MW", covering an active monitor
- [ ] Set start time 1 minute in the past, duration 30 minutes
- [ ] After next monitoring cycle: DOWN is detected but no notification fires
- [ ] Heartbeat for that cycle shows status 0 (DOWN) but is marked as during-maintenance
- [ ] Delete/expire the maintenance window
- [ ] After next cycle: DOWN notification fires as expected

## 7. Tags

- [ ] Open monitor edit dialog → add a tag "production"
- [ ] Add a second tag "critical" to the same monitor
- [ ] Tag filter buttons appear in the dashboard header
- [ ] Click tag "production" → dashboard filters to only monitors with that tag
- [ ] Click tag again → filter clears
- [ ] Remove a tag from a monitor → tag filter buttons update
- [ ] Multiple monitors with shared tags filter correctly

## 8. Settings

- [ ] Open settings panel
- [ ] **DoH**: toggle DNS-over-HTTPS off → save → verify DNS monitors still resolve
- [ ] **DoH**: toggle on, change provider to `https://dns.quad9.net/dns-query` → save → verify DNS monitors resolve
- [ ] **Re-alert interval**: change to 10 minutes → save → close → reopen → value persists
- [ ] **Recovery notifications**: toggle off → save → verify no recovery notification on UP transition
- [ ] **Retention mode**: change to "Compact" (hourly rollup) → save → verify settings persist
- [ ] Change back to "Extended" → save
- [ ] All settings persist after closing and reopening the settings panel

## 9. Status Page

- [ ] In settings, click "Open Status Page"
- [ ] A new tab opens showing the status page
- [ ] All active monitors are listed with their current status
- [ ] Overall status indicator is green (all UP), yellow (some degraded), or red (any DOWN)
- [ ] Status page auto-refreshes every 30 seconds
- [ ] Inactive monitors are NOT shown on the status page
- [ ] Uptime percentage is displayed per monitor

## 10. Import / Export

- [ ] Open settings → "Export Config"
- [ ] A JSON file downloads (e.g., `uptime-monitor-config.json`)
- [ ] Inspect the JSON: contains monitors, settings, tags, maintenance windows
- [ ] Delete all monitors via UI
- [ ] Open settings → "Import Config" → select the exported JSON file
- [ ] All monitors are restored with their original settings
- [ ] Tags and maintenance windows are restored
- [ ] Importing a malformed JSON file shows an error message (not silent failure)

## 11. Badge & Toolbar

- [ ] With all monitors UP, badge shows nothing or 0
- [ ] Create a DOWN monitor → badge shows the DOWN count
- [ ] Click the extension icon → badge popover lists failing monitors
- [ ] Fix the failing monitor → badge clears after next cycle
- [ ] With multiple DOWN monitors, badge shows correct total count

## 12. Data Retention

- [ ] (Time-dependent) After several hours of monitoring, verify old heartbeats are rolled up
- [ ] Open DB via devtools → check `heartbeat_rollup_hourly` table has data
- [ ] Verify `heartbeat_rollup_daily` table has data after threshold
- [ ] Check `heartbeat_rollup_weekly` table exists (data after longer period)
- [ ] Raw heartbeats older than retention period are pruned

## 13. Extension Reload & Persistence

- [ ] Reload extension (`chrome://extensions` reload button)
- [ ] All monitors are still present in the dashboard
- [ ] Settings are unchanged (DoH, re-alert interval, etc.)
- [ ] Tags and maintenance windows are preserved
- [ ] Monitoring resumes automatically (alarm re-registered)
- [ ] After 1 minute, a new heartbeat is recorded
- [ ] Previous heartbeats and history are still accessible in detail view

## 14. Edge Cases

- [ ] Create a monitor with an empty/invalid URL → form validation prevents save
- [ ] Create a monitor with an extremely long name (>100 chars) → truncated or rejected
- [ ] Rapidly toggle active/inactive on a monitor → no duplicate alarms
- [ ] Delete a monitor, then quickly add a new one → no ID collision
- [ ] Network offline: monitor shows DOWN with status "offline"
- [ ] Browser in background: alarms still fire and monitoring continues (Chrome throttles to 1 min)
- [ ] Push monitor: send a push event → verify heartbeat records correctly
- [ ] JSON Query monitor with invalid JSON response → shows parse error (not crash)
- [ ] Keyword monitor: case-sensitive vs case-insensitive matching works as expected
