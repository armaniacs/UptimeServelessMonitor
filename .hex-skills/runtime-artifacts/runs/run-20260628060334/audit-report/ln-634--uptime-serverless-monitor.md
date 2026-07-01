# Coverage Gaps Audit Report

## Project

- **Repository:** Uptime Serverless Monitor
- **Worker:** ln-634-test-coverage-auditor
- **Category:** Coverage Gaps
- **Run ID:** run-20260628060334
- **Date:** 2026-06-28

## Executive Summary

| Metric | Value |
|--------|-------|
| **Compliance Score** | **5.5 / 10** |
| Total Issues | 8 |
| CRITICAL | 0 |
| HIGH | 4 |
| MEDIUM | 4 |
| LOW | 0 |

The project has a solid foundation of unit tests for individual monitor check algorithms, notification predicates, retry logic, import/export validation, and SQL rollup semantics. However, the integration layers that actually run the product — the service worker monitoring cycle, the SQLite offscreen document pipeline, and the dashboard/status UI composables — are largely untested. This creates a significant risk that regressions in the core user journey and data path will not be caught by the current suite.

## Scope

- **Scan path:** `/Users/yaar/Playground/UptimeServelessMonitor/src`
- **Test path:** `/Users/yaar/Playground/UptimeServelessMonitor/tests`
- **Domain mode:** none (global audit)
- **Test framework:** Vitest 3.2.6 + jsdom + fake-indexeddb

## Tech Stack

- TypeScript 5.8
- Vue 3.5 with Composition API
- Vite 6 + CRXJS (Chrome MV3 extension)
- `@subframe7536/sqlite-wasm` for OPFS-backed SQLite
- Dexie 4 (legacy IndexedDB layer, used only during migration)
- Tailwind CSS 4

## Methodology

1. Scanned `src/` for money, security, data-integrity, and core-journey keywords.
2. Mapped each critical production file to existing test files by import, function name, and test description.
3. Applied two-layer detection:
   - **Layer 1:** keyword/function coverage search across all test files.
   - **Layer 2:** context analysis to skip helpers under 10 lines, downgrade E2E-covered paths, and eliminate false positives.
4. Classified remaining gaps by severity using priority mapping.
5. Calculated a compliance score based on category penalties.

> **Note:** The external `shared/references/` and `shared/templates/` files referenced by the worker contract were unavailable (404 from the upstream skills repo), so this audit used built-in `Read/Grep/Glob/Bash` tools as the fallback path.

## Critical Paths Classification

### Money Flows

No money-handling code was found. The extension does not process payments, discounts, taxes, refunds, or invoices. This category is not applicable.

### Security Flows

| Path | Function / Area | Test File | Status |
|------|-----------------|-----------|--------|
| `src/shared/hash.ts` | `hashUrl` SHA-256 URL hashing | `tests/unit/hash.test.ts` | Covered |
| `src/background/reporter.ts` | `sendReport` — sends `Authorization: Bearer <api_key>` | `tests/unit/reporter.test.ts` | Covered |
| `src/background/push.ts` | Push token lookup / external message | `tests/unit/push.test.ts` | Covered |

No authentication, authorization, password, or token-refresh flows exist. Security coverage is adequate for the app's surface area.

### Data Integrity

| Path | Function / Area | Test File | Status |
|------|-----------------|-----------|--------|
| `src/db/migration.ts` | `runMigrationIfNeeded` | `tests/unit/migration-logic.test.ts` | Covered (mocked) |
| `src/db/cleanup.ts` | `pruneHeartbeats` (Dexie) | `tests/unit/cleanup.test.ts` | Covered |
| `src/shared/import.ts` | `parseImportJson` | `tests/unit/import.test.ts` | Covered |
| `src/shared/export.ts` | `buildExportJson` | `tests/unit/export.test.ts` | Covered |
| `src/db/sqlite-client.ts` | Offscreen client lifecycle, request sending, error handling | — | **Gap** |
| `src/offscreen/main.ts` | Offscreen document → worker message relay | — | **Gap** |
| `src/offscreen/worker.ts` | Actual SQLite CRUD, serialization, migration, rollup | Duplicated in SQL-only tests | **Gap** |

### Core User Journeys

| Path | Function / Area | Test File | Status |
|------|-----------------|-----------|--------|
| `src/background/monitor.ts` | All monitor probes (HTTP, DNS, TCP, keyword, JSON, WebSocket) | `tests/unit/monitor.test.ts`, `dns.test.ts`, `tcp.test.ts`, `websocket.test.ts`, `keyword-json.test.ts` | Covered |
| `src/background/notification.ts` | Recovery / re-alert predicates | `tests/unit/notification.test.ts` | Covered |
| `src/background/retry.ts` | Retry loop | `tests/unit/retry.test.ts` | Covered |
| `src/background/maintenance.ts` | Maintenance window logic | `tests/unit/maintenance.test.ts` | Covered |
| `src/background/push.ts` | Push heartbeat / timeout | `tests/unit/push.test.ts` | Covered |
| `src/background/badge.ts` | Browser action badge update | — | **Gap** |
| `src/background/index.ts` | Full monitoring cycle, type dispatch, threshold checks, notification orchestration | — | **Gap** |
| `src/dashboard/composables/useMonitors.ts` | Monitor CRUD + polling | — | **Gap** |
| `src/dashboard/composables/useHeartbeats.ts` | Heartbeat query + polling | — | **Gap** |
| `src/dashboard/App.vue` + components | Dashboard UI interactions | — | **Gap** |
| `src/status/App.vue` | Public status page | — | **Gap** |

## Findings

### HIGH-1: SQLite worker implementation is not exercised by tests

- **File:** `src/offscreen/worker.ts`
- **Category:** Data Integrity
- **Priority:** 18
- **Severity:** HIGH
- **Domain:** —
- **Why critical:** This file owns the real database: schema creation, monitor/heartbeat/maintenance CRUD, JSON serialization/deserialization, atomic Dexie migration, and heartbeats rollup. A regression here corrupts or loses every monitor and heartbeat.
- **Current coverage:** `sqlite-schema.test.ts`, `sqlite-cleanup.test.ts`, `heartbeat-rollup.test.ts`, and `extended-retention.test.ts` duplicate the SQL logic inside their own helper functions. They do not import `worker.ts`, so serialization helpers (`monitorToValues`, `rowToMonitor`, `rowToHeartbeat`, `rowToMaintenance`), the request dispatcher, and error responses are untested.
- **Suggested test type:** Unit / Integration
- **Estimated effort:** L
- **Recommendation:** Add tests that import `handle` (or instantiate the worker) and assert each `DbRequest` variant returns the correct `DbResponse`. Cover `db.migrate` rollback on error, unknown request types, and malformed row edge cases.

### HIGH-2: Offscreen document plumbing is untested

- **Files:** `src/db/sqlite-client.ts`, `src/offscreen/main.ts`
- **Category:** Data Integrity
- **Priority:** 17
- **Severity:** HIGH
- **Domain:** —
- **Why critical:** All data flows through `sqliteClient` → `offscreen/main.ts` → `worker.ts`. If `ensureOffscreen`, `send`, request-id correlation, sender validation, or worker error routing break, the entire app stops reading or writing data.
- **Current coverage:** None.
- **Suggested test type:** Integration
- **Estimated effort:** M
- **Recommendation:** Mock `chrome.offscreen` and `chrome.runtime.sendMessage` to test document creation, request/response round-trips, error propagation, and `resetOffscreenReady` behavior. Test `offscreen/main.ts` by mocking the `Worker` and `chrome.runtime.onMessage` listeners.

### HIGH-3: Service worker monitoring cycle is untested

- **File:** `src/background/index.ts`
- **Category:** Core User Journey
- **Priority:** 18
- **Severity:** HIGH
- **Domain:** —
- **Why critical:** This is the engine of the extension: alarm handling, cooldown logic, monitor type dispatch, response-time threshold enforcement, heartbeat persistence, notification decisions, maintenance suppression, and USH reporting. A bug here means monitors silently fail or users get spurious / missing alerts.
- **Current coverage:** None.
- **Suggested test type:** Integration
- **Estimated effort:** L
- **Recommendation:** Mock `chrome.alarms`, `chrome.storage`, `chrome.notifications`, and the SQLite client, then assert:
  - `runMonitoringCycle` fetches active monitors and runs each.
  - `runMonitor` dispatches the correct probe by type.
  - Response-time thresholds flip status to DOWN.
  - `notifyIfChanged` respects maintenance windows, recovery settings, and re-alert intervals.
  - USH reports are sent when configured.

### HIGH-4: Dashboard composables are untested

- **Files:** `src/dashboard/composables/useMonitors.ts`, `src/dashboard/composables/useHeartbeats.ts`
- **Category:** Core User Journey
- **Priority:** 16
- **Severity:** HIGH
- **Domain:** —
- **Why critical:** These composables implement the user's primary interactions (add/update/delete/toggle monitors, load heartbeats) and lifecycle (polling, cleanup). Bugs here leave the UI out of sync or cause resource leaks.
- **Current coverage:** None.
- **Suggested test type:** Unit (Vue Test Utils / `flush-promises`)
- **Estimated effort:** M
- **Recommendation:** Mount a test component that uses each composable, mock `sqliteClient` and `chrome.runtime.sendMessage`, and assert load/add/update/delete/toggle behavior, polling intervals, and cleanup on unmount.

### MEDIUM-1: Badge update logic is untested

- **File:** `src/background/badge.ts`
- **Category:** Core User Journey (user-facing status)
- **Priority:** 12
- **Severity:** MEDIUM
- **Domain:** —
- **Why critical:** The badge is the first thing a user sees. Incorrect counts or missing updates degrade trust in the monitor state.
- **Current coverage:** None.
- **Suggested test type:** Unit
- **Estimated effort:** S
- **Recommendation:** Mock `chrome.action` and `sqliteClient`, then assert badge text is empty when no monitors are active, counts DOWN monitors correctly, caps at `99+`, and sets the red background color.

### MEDIUM-2: Settings retrieval is untested

- **File:** `src/shared/settings.ts`
- **Category:** Data Integrity
- **Priority:** 11
- **Severity:** MEDIUM
- **Domain:** —
- **Why critical:** Defaults must merge correctly with user settings; otherwise retention mode, DoH provider, or notification preferences can silently revert.
- **Current coverage:** None.
- **Suggested test type:** Unit
- **Estimated effort:** S
- **Recommendation:** Mock `chrome.storage.local.get` and assert `getSettings` merges partial user settings with `DEFAULT_SETTINGS`.

### MEDIUM-3: Public status page is untested

- **File:** `src/status/App.vue`
- **Category:** Core User Journey
- **Priority:** 12
- **Severity:** MEDIUM
- **Domain:** —
- **Why critical:** The status page is an external-facing view of uptime. Errors in `refresh`, computed status maps, or `computeStats` usage produce incorrect public status.
- **Current coverage:** None.
- **Suggested test type:** Component (Vue Test Utils)
- **Estimated effort:** M
- **Recommendation:** Mount `App.vue`, mock `sqliteClient`, and assert monitors render, overall status label/color update, and the 30-second refresh timer is installed.

### MEDIUM-4: Dashboard UI components are untested

- **Files:** `src/dashboard/App.vue`, `src/dashboard/components/*.vue`
- **Category:** Core User Journey
- **Priority:** 11
- **Severity:** MEDIUM
- **Domain:** —
- **Why critical:** Users interact with the dashboard to manage monitors and view history. Untested component behavior can hide bugs in modal validation, list rendering, chart integration, and settings toggles.
- **Current coverage:** None.
- **Suggested test type:** Component (Vue Test Utils)
- **Estimated effort:** L
- **Recommendation:** Add component tests for at least `MonitorList`, `MonitorCard`, `AddMonitorModal`, and `SettingsPanel`. Focus on user actions: adding a monitor, deleting with confirmation, toggling active state, and opening/closing settings.

## Scoring

### Category Scores

| Check | Score | Notes |
|-------|-------|-------|
| `money_flow_coverage` | 10/10 | No money flows in this app. |
| `security_flow_coverage` | 8/10 | URL hashing and API-key reporting are tested. No auth layer exists. |
| `data_integrity_coverage` | 4/10 | Migration orchestration, import/export, and cleanup are tested, but the actual SQLite client/worker pipeline is not. |
| `core_journey_coverage` | 4/10 | Probe algorithms and predicates are well covered, but the end-to-end monitoring cycle and dashboard/status UI are not. |

### Overall Calculation

The overall score is the rounded average of the four category scores, penalized for each unclassified HIGH gap:

```
Base category average = (10 + 8 + 4 + 4) / 4 = 6.5
HIGH gap penalty     = 4 * 0.25 = 1.0
Final score          = 6.5 - 1.0 = 5.5 / 10
```

### Severity Counts

| Severity | Count |
|----------|-------|
| CRITICAL | 0 |
| HIGH | 4 |
| MEDIUM | 4 |
| LOW | 0 |

## Recommendations (Priority Order)

1. **Add integration tests for the SQLite pipeline** (`sqlite-client.ts` → `offscreen/main.ts` → `worker.ts`). This is the highest-impact gap because it protects all data operations.
2. **Add integration tests for the service worker monitoring cycle** (`background/index.ts`). This validates the product's primary value proposition.
3. **Add Vue component/composable tests** for `useMonitors`, `useHeartbeats`, `App.vue`, and key components. This catches UI regressions.
4. **Backfill smaller unit tests** for `badge.ts` and `settings.ts`.
5. **Consider E2E tests** using a headless Chrome environment or `webapp-testing` skill once the integration layers are covered.

## Appendix A: Coverage Map

| Production File | Covered By | Gap Severity |
|-----------------|------------|--------------|
| `src/background/index.ts` | — | HIGH |
| `src/background/monitor.ts` | `monitor.test.ts`, `dns.test.ts`, `tcp.test.ts`, `websocket.test.ts`, `keyword-json.test.ts` | — |
| `src/background/notification.ts` | `notification.test.ts` | — |
| `src/background/retry.ts` | `retry.test.ts` | — |
| `src/background/reporter.ts` | `reporter.test.ts` | — |
| `src/background/push.ts` | `push.test.ts` | — |
| `src/background/badge.ts` | — | MEDIUM |
| `src/background/maintenance.ts` | `maintenance.test.ts` | — |
| `src/db/index.ts` | — | LOW (trivial re-export) |
| `src/db/interface.ts` | — | LOW (interface only) |
| `src/db/schema.ts` | `cleanup.test.ts`, `migration-logic.test.ts` | LOW (schema definition) |
| `src/db/migration.ts` | `migration-logic.test.ts` | — |
| `src/db/cleanup.ts` | `cleanup.test.ts` | — |
| `src/db/sqlite-client.ts` | — | HIGH |
| `src/offscreen/main.ts` | — | HIGH |
| `src/offscreen/worker.ts` | SQL duplicated only | HIGH |
| `src/offscreen/protocol.ts` | `offscreen-message-protocol.test.ts` | — |
| `src/shared/types.ts` | — | LOW (types only) |
| `src/shared/settings.ts` | — | MEDIUM |
| `src/shared/import.ts` | `import.test.ts` | — |
| `src/shared/export.ts` | `export.test.ts` | — |
| `src/shared/hash.ts` | `hash.test.ts` | — |
| `src/shared/status-logic.ts` | `status-logic.test.ts` | — |
| `src/shared/tag-filter.ts` | `tag-filter.test.ts` | — |
| `src/dashboard/main.ts` | — | LOW (boilerplate) |
| `src/dashboard/App.vue` | — | MEDIUM |
| `src/dashboard/components/*.vue` | — | MEDIUM |
| `src/dashboard/composables/useMonitors.ts` | — | HIGH |
| `src/dashboard/composables/useHeartbeats.ts` | — | HIGH |
| `src/dashboard/stats-logic.ts` | `stats-logic.test.ts` | — |
| `src/dashboard/response-chart-logic.ts` | `response-chart.test.ts` | — |
| `src/dashboard/heartbeat-bar-logic.ts` | `heartbeat-bar.test.ts` | — |
| `src/status/main.ts` | — | LOW (boilerplate) |
| `src/status/App.vue` | — | MEDIUM |

## Appendix B: Fallback Statement

External reference files (`shared/references/audit_worker_core_contract.md`, `audit_scoring.md`, `two_layer_detection.md`, `mcp_tool_preferences.md`, `mcp_integration_patterns.md`, `audit_summary_contract.md`, `audit_output_schema.md`) and the report template (`shared/templates/audit_worker_report_template.md`) were not resolvable locally or via WebFetch (404). The audit proceeded using the built-in toolset and the worker instructions embedded in the skill definition.
