# PBI-16: ローカルステータスページ

## ユーザーストーリー
**USMユーザーとして**、監視中のサービス一覧と現在の稼働状況をシンプルな1ページで確認・共有したい、なぜなら **チームメンバーやステークホルダーに現在の状況を一目で伝えるページが欲しいから**

## ビジネス価値
- Uptime Kumaのステータスページと同等のビューを提供
- 拡張機能のダッシュボードとは別に、閲覧専用の整理されたページを提供できる

---

## BDD受け入れシナリオ

```gherkin
Scenario: ステータスページを開く
  Given 3つのモニターが登録されている
  When  ユーザーがダッシュボードの "ステータスページ" ボタンを押す
  Then  新しいタブに全モニターの稼働状況一覧が表示される
  And   各モニターの名前・現在ステータス・稼働率・ハートビートバーが表示される

Scenario: 全サービスが正常なとき
  Given 全モニターが UP
  When  ステータスページを開く
  Then  ページ上部に "All Systems Operational" と表示される

Scenario: 1つでもDOWNのとき
  Given 1つ以上のモニターが DOWN
  When  ステータスページを開く
  Then  ページ上部に "Partial Outage" または "Major Outage" と表示される
```

---

## 受け入れ基準
- [ ] `src/status/index.html` と `src/status/App.vue` を新規作成する
- [ ] `vite.config.ts` の `rollupOptions.input` にステータスページを追加する
- [ ] ダッシュボードの `SettingsPanel.vue` に「ステータスページを開く」ボタンを追加する
- [ ] ステータスページは読み取り専用（編集UI不要）
- [ ] 表示内容: 全体ステータスバナー、各モニターのカード（名前・UP/DOWN・稼働率24h・ハートビートバー）
- [ ] 自動リフレッシュ: 30秒ごとにDBから再取得
- [ ] ステータスページは `web_accessible_resources` に追加する

## テスト戦略
- 全体ステータス判定ロジック（全UP/一部DOWN/全DOWN）を純粋関数として単体テスト

## 技術的考慮事項
- ステータスページも同じ Dexie DB にアクセスできる（同一拡張内のページ）
- `useMonitors` + `useHeartbeats` composables を再利用
- 外部公開は不可（Chrome拡張のローカルページのため）
- 将来的にスクリーンショットで共有するユースケースを想定したシンプルなレイアウト

---

## ジュニア開発者向け: 実装手順ガイド

### 全体像を掴む

このPBIでは「ダッシュボード（全機能入り）」とは別に、「見るだけのシンプルなステータスページ」を追加します。技術的には、新しいHTMLページを作ってViteのビルド対象に追加するだけです。

既存の `src/dashboard/` を参考にすれば、ほぼコピーして不要な部分を削るだけで作れます。

---

### ステップ1: 全体ステータス判定ロジックをテスト先行で実装する

まずロジックを純粋関数として書いてテストします。

ファイル: `src/shared/status-logic.ts` を新規作成

```typescript
export type OverallStatus = 'operational' | 'partial_outage' | 'major_outage'

export function computeOverallStatus(
  monitors: { id?: number }[],
  latestHeartbeats: Map<number, { status: 0 | 1 }>
): OverallStatus {
  if (monitors.length === 0) return 'operational'
  
  const downCount = monitors.filter(m =>
    m.id != null && (latestHeartbeats.get(m.id!)?.status ?? 1) === 0
  ).length
  
  if (downCount === 0) return 'operational'
  if (downCount < monitors.length) return 'partial_outage'
  return 'major_outage'
}
```

テストファイル: `tests/unit/status-logic.test.ts` を新規作成

```typescript
import { describe, it, expect } from 'vitest'
import { computeOverallStatus } from '@/shared/status-logic'

describe('computeOverallStatus', () => {
  const monitors = [{ id: 1 }, { id: 2 }, { id: 3 }]

  it('全UP → operational', () => {
    const hbs = new Map([[1, { status: 1 as const }], [2, { status: 1 as const }], [3, { status: 1 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('operational')
  })

  it('一部DOWN → partial_outage', () => {
    const hbs = new Map([[1, { status: 1 as const }], [2, { status: 0 as const }], [3, { status: 1 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('partial_outage')
  })

  it('全DOWN → major_outage', () => {
    const hbs = new Map([[1, { status: 0 as const }], [2, { status: 0 as const }], [3, { status: 0 as const }]])
    expect(computeOverallStatus(monitors, hbs)).toBe('major_outage')
  })

  it('モニターなし → operational', () => {
    expect(computeOverallStatus([], new Map())).toBe('operational')
  })
})
```

`make test` でグリーンになることを確認してから次へ。

---

### ステップ2: `src/status/` ディレクトリを作成する

ファイル構成:

```
src/status/
├── index.html     # HTMLエントリーポイント
├── main.ts        # Vue マウント
└── App.vue        # ステータスページのUIすべて
```

**`src/status/index.html`:**

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Status — Uptime Serverless Monitor</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

**`src/status/main.ts`:**

```typescript
import { createApp } from 'vue'
import App from './App.vue'
import '../dashboard/index.css'  // Tailwind CSS を共有（ダッシュボードと同じcssを使う）

createApp(App).mount('#app')
```

**`src/status/App.vue`:**

```vue
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { db } from '@/db'
import { computeStats } from '@/dashboard/stats-logic'
import { computeOverallStatus } from '@/shared/status-logic'
import HeartbeatBar from '@/dashboard/components/HeartbeatBar.vue'
import type { Monitor, Heartbeat } from '@/shared/types'

const monitors = ref<Monitor[]>([])
const heartbeatsMap = ref<Map<number, Heartbeat[]>>(new Map())

async function refresh() {
  monitors.value = await db.monitors.filter(m => m.active === true).toArray()
  const map = new Map<number, Heartbeat[]>()
  for (const m of monitors.value) {
    const hbs = await db.heartbeats
      .where('monitor_id').equals(m.id!).reverse().limit(90).toArray()
    map.set(m.id!, hbs)
  }
  heartbeatsMap.value = map
}

// latestStatusMap: モニターID → 最新ステータス
const latestStatusMap = computed(() => {
  const m = new Map<number, { status: 0 | 1 }>()
  for (const [id, hbs] of heartbeatsMap.value) {
    if (hbs[0]) m.set(id, { status: hbs[0].status })
  }
  return m
})

const overall = computed(() =>
  computeOverallStatus(monitors.value, latestStatusMap.value)
)

const overallLabel = computed(() => ({
  operational: 'All Systems Operational',
  partial_outage: 'Partial Outage',
  major_outage: 'Major Outage',
}[overall.value]))

const overallColor = computed(() => ({
  operational: 'bg-green-600',
  partial_outage: 'bg-yellow-500',
  major_outage: 'bg-red-600',
}[overall.value]))

onMounted(() => {
  refresh()
  const timer = setInterval(refresh, 30_000)
  onUnmounted(() => clearInterval(timer))
})
</script>

<template>
  <div class="min-h-screen bg-gray-950 text-white p-6">
    <h1 class="text-2xl font-bold mb-6">Uptime Serverless Monitor</h1>

    <!-- 全体ステータスバナー -->
    <div :class="['rounded-xl px-6 py-4 mb-8 text-lg font-semibold', overallColor]">
      {{ overallLabel }}
    </div>

    <!-- モニター一覧 -->
    <div class="space-y-4">
      <div
        v-for="m in monitors"
        :key="m.id"
        class="bg-gray-900 rounded-xl p-4 space-y-2"
      >
        <div class="flex items-center justify-between">
          <span class="font-medium">{{ m.name }}</span>
          <span
            :class="latestStatusMap.get(m.id!)?.status === 1
              ? 'text-green-400' : 'text-red-400'"
            class="text-sm font-semibold"
          >
            {{ latestStatusMap.get(m.id!)?.status === 1 ? '● UP' : '● DOWN' }}
          </span>
        </div>
        <HeartbeatBar :heartbeats="heartbeatsMap.get(m.id!) ?? []" />
        <div class="text-xs text-gray-500">
          稼働率 (24h):
          {{ computeStats(heartbeatsMap.get(m.id!) ?? []).uptime24h?.toFixed(2) ?? '--' }}%
        </div>
      </div>
    </div>

    <p class="text-xs text-gray-600 mt-8 text-right">30秒ごとに自動更新</p>
  </div>
</template>
```

---

### ステップ3: `vite.config.ts` にステータスページを追加する

ファイル: `vite.config.ts`

```typescript
build: {
  rollupOptions: {
    input: {
      dashboard: path.resolve(__dirname, 'src/dashboard/index.html'),
      status: path.resolve(__dirname, 'src/status/index.html'),  // ← 追加
    },
  },
},
```

---

### ステップ4: `manifest.json` に `web_accessible_resources` を追加する

ファイル: `manifest.json`

```json
"web_accessible_resources": [
  {
    "resources": ["src/dashboard/index.html"],
    "matches": ["<all_urls>"]
  },
  {
    "resources": ["src/status/index.html"],
    "matches": ["<all_urls>"]
  }
]
```

---

### ステップ5: `SettingsPanel.vue` に「ステータスページを開く」ボタンを追加する

ファイル: `src/dashboard/components/SettingsPanel.vue`

既存のエクスポートボタンの近くに追加します。

```typescript
function openStatusPage() {
  const url = chrome.runtime.getURL('src/status/index.html')
  window.open(url, '_blank')
}
```

```html
<button
  class="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-500 transition"
  @click="openStatusPage"
>
  ステータスページ
</button>
```

---

### 確認方法

1. `make build` でビルドが通ることを確認
2. Chromeで拡張をリロード
3. ダッシュボードのSettingsPanelから「ステータスページ」ボタンを押す
4. 新しいタブでステータスページが表示される
5. 30秒待つか、別タブでモニターをDOWNにして再確認

---

## Definition of Done
- [ ] 単体テスト全パス（全体ステータス判定）
- [ ] 既存テスト全パス
- [ ] ステータスページが正しく表示される
- [ ] 30秒ごとに自動更新される
