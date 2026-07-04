# PBI-18: モニターのタグ・グルーピング

## ユーザーストーリー
**USMユーザーとして**、複数のモニターをタグで分類・フィルタリングしたい、なぜなら **監視対象が増えてきたときにカテゴリ（本番/開発/外部サービス等）で整理して見やすくしたいから**

## ビジネス価値
- モニター数が増えても一覧が整理され見通しが良くなる
- Uptime Kumaの「Group」タイプ相当の整理機能

---

## BDD受け入れシナリオ

```gherkin
Scenario: モニターにタグを付ける
  Given モニター登録・編集画面を開いている
  When  ユーザーが "production" タグを入力して追加する
  Then  モニターカードに "production" タグが表示される

Scenario: タグでフィルタリングする
  Given "production" タグのモニターが2件、"staging" タグが1件ある
  When  ユーザーが "production" タグを選択してフィルタリングする
  Then  "production" タグのモニター2件のみ表示される

Scenario: タグなしでは全件表示
  Given 複数タグのモニターが混在する
  When  フィルターをクリアする
  Then  全モニターが表示される
```

---

## 受け入れ基準
- [x] `Monitor` に `tags: string[]`（デフォルト: `[]`）が追加される
- [x] `AddMonitorModal.vue` / `EditMonitorModal.vue` にタグ入力UI（カンマ区切りまたは Enter で追加）を追加する
- [x] `MonitorCard.vue` にタグバッジを表示する
- [x] `MonitorList.vue` にタグフィルターUIを追加する（アクティブタグ選択でフィルタリング）
- [x] DBスキーマのバージョンアップ（tags フィールド追加）

## テスト戦略
### 単体テスト
- タグフィルタリングロジック（純粋関数）: タグ一致・全件・空タグ

## 技術的考慮事項
- `tags` は IndexedDB に JSON 配列として保存（Dexie は配列フィールドをそのまま保存可能）
- タグのインデックスは不要（フィルタはJS側でメモリ内フィルタリング）
- DB version up が必要（`tags` フィールド追加。既存レコードは `[]` として扱われる）

---

## ジュニア開発者向け: 実装手順ガイド

### 全体像を掴む

このPBIは「Monitor に `tags` フィールドを追加して、それを使うUIを複数箇所に追加する」作業です。DBスキーマ変更・型追加・UI追加と変更箇所は多いですが、1つ1つは難しくありません。

**PBI-17（メンテナンス）と同時に進める場合の注意:** 両方ともDBバージョンアップが必要です。片方が version 2 を使っているなら、もう片方は version 3 に上げる必要があります。バージョン番号が衝突しないよう調整してください。

---

### ステップ1: `types.ts` に `tags` フィールドを追加する

ファイル: `src/shared/types.ts`

```typescript
export interface Monitor {
  id?: number
  name: string
  type: MonitorType
  url: string
  hash_mode: HashMode
  interval_sec: number
  active: boolean
  max_response_ms?: number
  keyword?: string
  keyword_absent?: boolean
  json_path?: string
  expected_value?: string
  tags?: string[]    // ← 追加（optional にする — 既存データは undefined になるが [] として扱う）
}
```

**なぜ `string[]` でなく `string[] | undefined`（optional）にするのか:**
- 既存のheartbeatデータには `tags` がない
- Dexie はフィールドがなくても読み込めるが、TypeScript の型チェックで `undefined` が来うることを明示する
- UIでは `monitor.tags ?? []` と書けば安全に使える

---

### ステップ2: `db/schema.ts` をバージョンアップする

ファイル: `src/db/schema.ts`

`tags` フィールドは配列なので Dexie の `stores()` でインデックス指定は不要（配列はインデックス対象にしない）。ただし、新しいバージョンを追加することで Dexie がスキーマの変更を認識します。

**PBI-17を先に実装していない場合（version 2 を使う）:**
```typescript
this.version(2).stores({
  monitors: '++id, name, type, active',
  heartbeats: '++id, monitor_id, time',
})
```

**PBI-17を先に実装してversion 2が使用済みの場合（version 3 を使う）:**
```typescript
// version(2) は PBI-17 が追加済み
// version(3) でフィールド定義は変わらないが Dexie にマイグレーションを認識させる
this.version(3).stores({
  monitors: '++id, name, type, active',
  heartbeats: '++id, monitor_id, time',
  maintenances: '++id',
})
```

**重要:** `tags` フィールドはインデックス対象でないため `stores()` の文字列には書かない。しかし `Monitor` インターフェースに追加した時点で、新しく保存されるレコードには自動的に含まれる。

---

### ステップ3: タグフィルタリングロジックをテスト先行で実装する

ファイル: `src/shared/tag-filter.ts` を新規作成

```typescript
import type { Monitor } from './types'

export function filterByTag(monitors: Monitor[], tag: string | null): Monitor[] {
  if (!tag) return monitors
  return monitors.filter(m => (m.tags ?? []).includes(tag))
}

export function collectAllTags(monitors: Monitor[]): string[] {
  const set = new Set<string>()
  for (const m of monitors) {
    for (const t of m.tags ?? []) set.add(t)
  }
  return [...set].sort()
}
```

テストファイル: `tests/unit/tag-filter.test.ts`

```typescript
import { describe, it, expect } from 'vitest'
import { filterByTag, collectAllTags } from '@/shared/tag-filter'
import type { Monitor } from '@/shared/types'

const base = { name: '', type: 'http' as const, url: '', hash_mode: 'path' as const, interval_sec: 60, active: true }

const monitors: Monitor[] = [
  { ...base, id: 1, tags: ['production', 'api'] },
  { ...base, id: 2, tags: ['production'] },
  { ...base, id: 3, tags: ['staging'] },
  { ...base, id: 4 },  // タグなし（undefined）
]

describe('filterByTag', () => {
  it('tag=null で全件返す', () => {
    expect(filterByTag(monitors, null)).toHaveLength(4)
  })

  it('"production" で2件', () => {
    expect(filterByTag(monitors, 'production')).toHaveLength(2)
  })

  it('"staging" で1件', () => {
    expect(filterByTag(monitors, 'staging')).toHaveLength(1)
  })

  it('存在しないタグで0件', () => {
    expect(filterByTag(monitors, 'unknown')).toHaveLength(0)
  })
})

describe('collectAllTags', () => {
  it('全タグを重複なくソート済みで返す', () => {
    expect(collectAllTags(monitors)).toEqual(['api', 'production', 'staging'])
  })
})
```

`make test` でグリーンになることを確認。

---

### ステップ4: `AddMonitorModal.vue` にタグ入力UIを追加する

ファイル: `src/dashboard/components/AddMonitorModal.vue`

```typescript
// script setup に追加
const tagInput = ref('')
const tags = ref<string[]>(props.initial?.tags ?? [])

function addTag() {
  const t = tagInput.value.trim()
  if (t && !tags.value.includes(t)) {
    tags.value.push(t)
  }
  tagInput.value = ''
}

function removeTag(tag: string) {
  tags.value = tags.value.filter(t => t !== tag)
}
```

```typescript
// submit() 内の data オブジェクトに追加
const data: Omit<Monitor, 'id'> = {
  // ... 既存フィールド ...
  tags: tags.value.length > 0 ? tags.value : undefined,
}
```

```html
<!-- template に追加（間隔フィールドの前あたり） -->
<div class="space-y-2">
  <div class="flex gap-2">
    <input
      v-model="tagInput"
      placeholder="タグ（Enter で追加）"
      class="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-green-500"
      @keydown.enter.prevent="addTag"
    />
    <button
      class="px-3 py-2 bg-gray-700 text-white rounded-lg text-sm hover:bg-gray-600"
      @click="addTag"
    >追加</button>
  </div>
  <div class="flex flex-wrap gap-1">
    <span
      v-for="tag in tags"
      :key="tag"
      class="inline-flex items-center gap-1 bg-blue-900 text-blue-200 text-xs px-2 py-1 rounded-full"
    >
      {{ tag }}
      <button class="hover:text-white" @click="removeTag(tag)">✕</button>
    </span>
  </div>
</div>
```

---

### ステップ5: `MonitorCard.vue` にタグバッジを表示する

ファイル: `src/dashboard/components/MonitorCard.vue`

モニター名の下あたりにタグバッジを追加:

```html
<!-- タグバッジ -->
<div v-if="(monitor.tags ?? []).length > 0" class="flex flex-wrap gap-1 mt-1">
  <span
    v-for="tag in monitor.tags"
    :key="tag"
    class="text-xs bg-blue-900 text-blue-300 px-2 py-0.5 rounded-full"
  >{{ tag }}</span>
</div>
```

---

### ステップ6: `MonitorList.vue` にタグフィルターUIを追加する

ファイル: `src/dashboard/components/MonitorList.vue`

```typescript
// script setup に追加
import { filterByTag, collectAllTags } from '@/shared/tag-filter'

const activeTag = ref<string | null>(null)

const allTags = computed(() => collectAllTags(monitors.value))

const filteredMonitors = computed(() => filterByTag(monitors.value, activeTag.value))
```

既存の `monitors.value` を使っていた `v-for` を `filteredMonitors` に変更:

```html
<!-- タグフィルター（モニター一覧の上に追加） -->
<div v-if="allTags.length > 0" class="flex flex-wrap gap-2 mb-4">
  <button
    class="text-xs px-3 py-1 rounded-full transition"
    :class="activeTag === null ? 'bg-green-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
    @click="activeTag = null"
  >すべて</button>
  <button
    v-for="tag in allTags"
    :key="tag"
    class="text-xs px-3 py-1 rounded-full transition"
    :class="activeTag === tag ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'"
    @click="activeTag = activeTag === tag ? null : tag"
  >{{ tag }}</button>
</div>

<!-- v-for の対象を filteredMonitors に変更 -->
<MonitorCard
  v-for="monitor in filteredMonitors"
  :key="monitor.id"
  ...
/>
```

---

### 確認方法

1. `make test` で全テスト通過を確認
2. `make build` でビルドが通ることを確認
3. 拡張をChrome にリロード
4. モニター追加・編集でタグを入力し、カードにバッジが表示されることを確認
5. フィルターボタンでモニターが絞り込まれることを確認

---

## Definition of Done
- [x] 単体テスト全パス（フィルタリングロジック）
- [x] 既存テスト全パス
- [x] タグを付けてフィルタリングできることを手動確認
