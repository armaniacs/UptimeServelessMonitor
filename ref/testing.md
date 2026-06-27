# Testing

Tests use **Vitest** with **jsdom** environment and **fake-indexeddb** for Dexie.

## Run Tests

```sh
npm test          # single run
npm run test:watch  # watch mode
```

## Test Structure

```
tests/
├── setup.ts                    # global test setup (fake-indexeddb, chrome stubs)
├── stats-logic.test.ts
└── unit/
    ├── cleanup.test.ts         # pruneHeartbeats
    ├── dns.test.ts             # checkDns
    ├── export.test.ts          # buildExportJson
    ├── hash.test.ts            # hashUrl
    ├── heartbeat-bar.test.ts   # heartbeat bar slot logic
    ├── import.test.ts          # import validation
    ├── keyword-json.test.ts    # checkKeyword, checkJsonQuery
    ├── maintenance.test.ts     # isInMaintenance
    ├── monitor.test.ts         # checkHttp, checkTcp, checkWebSocket
    ├── notification.test.ts    # isRecovery, shouldNotify
    ├── push.test.ts            # handlePushHeartbeat, checkPushTimeout
    ├── reporter.test.ts        # sendReport / USH payload
    ├── response-chart.test.ts  # chart dataset logic
    ├── retry.test.ts           # checkWithRetry
    ├── status-logic.test.ts    # status derivation
    ├── tag-filter.test.ts      # tag filtering
    ├── tcp.test.ts             # checkTcp
    └── websocket.test.ts       # checkWebSocket
```

## Key Patterns

- Chrome APIs (`chrome.storage`, `chrome.notifications`, `chrome.action`) are stubbed in `tests/setup.ts`
- `fake-indexeddb` provides an in-memory IndexedDB for Dexie
- Time-sensitive tests (e.g., cleanup, push timeout) inject `now` as a parameter to avoid flakiness
