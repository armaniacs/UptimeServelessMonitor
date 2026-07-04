import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import AddMonitorModal from '@/dashboard/components/AddMonitorModal.vue'
import type { Monitor } from '@/shared/types'
import { createChromeMock } from '../helpers/chrome-mock'

// AddMonitorModal テンプレート内で chrome.runtime.id を参照するため
// Vue の globalProperties に chrome を注入する
const chromeMock = createChromeMock({
  runtime: { id: 'test-ext-id' },
})

function findBtn(wrapper: ReturnType<typeof mount>, text: string) {
  return wrapper.findAll('button').find(b => b.text().includes(text))!
}

// 送信ボタン（submit）を見つける: クラスに green-600 を含むボタン
function findSubmitBtn(wrapper: ReturnType<typeof mount>) {
  return wrapper.findAll('button').find(b =>
    b.classes().includes('bg-green-600') && (b.text().includes('追加') || b.text().includes('保存'))
  )!
}

describe('AddMonitorModal', () => {
  beforeEach(() => {
    ;(globalThis as any).chrome = chromeMock
  })

  afterEach(() => { vi.restoreAllMocks() })

  function mountModal(props: Record<string, unknown> = {}) {
    return mount(AddMonitorModal, {
      props,
      global: {
        config: {
          globalProperties: { chrome: chromeMock },
        },
      },
    })
  }

  it('新規追加モードで「監視を追加」ヘッダーを表示する', () => {
    const wrapper = mountModal()
    expect(wrapper.text()).toContain('監視を追加')
  })

  it('initial プロパスがある場合は「監視を編集」ヘッダーを表示する', () => {
    const wrapper = mountModal({
      initial: { id: 1, name: 'Existing', type: 'http', url: 'https://x.com', hash_mode: 'path', interval_sec: 60, active: true },
    })
    expect(wrapper.text()).toContain('監視を編集')
  })

  it('initial プロパスの値をフォームに反映する', () => {
    const wrapper = mountModal({
      initial: { id: 1, name: 'My Monitor', type: 'dns', url: 'example.com', hash_mode: 'fqdn', interval_sec: 120, active: true },
    })
    expect((wrapper.find('input[placeholder="表示名"]').element as HTMLInputElement).value).toBe('My Monitor')
    expect(wrapper.text()).toContain('DNS')
  })

  it('表示名が空の場合はバリデーションエラーを表示する', async () => {
    const wrapper = mountModal()
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('表示名は必須です')
  })

  it('push タイプ以外で URL が空の場合はバリデーションエラーを表示する', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('Test')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('URLは必須です')
  })

  it('push タイプでは URL 必須チェックをスキップする', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('Push Monitor')
    await findBtn(wrapper, 'PUSH').trigger('click')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('URLは必須です')
  })

  it('keyword タイプでキーワードが空の場合はバリデーションエラーを表示する', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('Keyword Test')
    await wrapper.find('input[placeholder*="example.com"]').setValue('https://example.com')
    await findBtn(wrapper, 'KEYWORD').trigger('click')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('キーワードは必須です')
  })

  it('json_query タイプで JSONパスと期待値が空の場合はバリデーションエラー', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('JSON Test')
    await wrapper.find('input[placeholder*="example.com"]').setValue('https://example.com')
    await findBtn(wrapper, 'JSON_QUERY').trigger('click')
    const jsonPathInput = wrapper.find('input[placeholder*="JSONパス"]')
    await jsonPathInput.setValue('')
    const expectedInput = wrapper.find('input[placeholder*="期待値"]')
    await expectedInput.setValue('')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('JSONパスと期待値は必須です')
  })

  it('http-port タイプでパスを含む URL の場合はバリデーションエラーを表示する', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('HTTP Port Test')
    await findBtn(wrapper, 'HTTP-PORT').trigger('click')
    await wrapper.find('input[placeholder="example.com:5432"]').setValue('example.com/path/to/api')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('HTTP-PORT モニターは host:port 形式のみ対応しています')
  })

  it('http-port タイプで host:port 形式の URL は正常に送信される', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('HTTP Port Test')
    await findBtn(wrapper, 'HTTP-PORT').trigger('click')
    await wrapper.find('input[placeholder="example.com:5432"]').setValue('example.com:5432')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()

    const emitted = wrapper.emitted('add')
    expect(emitted).toHaveLength(1)
    expect(emitted![0][0]).toMatchObject({ name: 'HTTP Port Test', type: 'http-port', url: 'example.com:5432' })
  })

  it('正常に入力して追加ボタンを押すと add イベントを発行する', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('New Monitor')
    await wrapper.find('input[placeholder*="example.com"]').setValue('https://new.com')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()

    const emitted = wrapper.emitted('add')
    expect(emitted).toHaveLength(1)
    expect(emitted![0][0]).toMatchObject({ name: 'New Monitor', type: 'http', url: 'https://new.com' })
  })

  it('追加後に close イベントを発行する', async () => {
    const wrapper = mountModal()
    await wrapper.find('input[placeholder="表示名"]').setValue('Test')
    await wrapper.find('input[placeholder*="example.com"]').setValue('https://test.com')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('initial がある場合は update イベントを発行する', async () => {
    const wrapper = mountModal({
      initial: { id: 5, name: 'Old', type: 'http', url: 'https://old.com', hash_mode: 'path', interval_sec: 60, active: true },
    })
    await wrapper.find('input[placeholder="表示名"]').setValue('Updated')
    await findSubmitBtn(wrapper).trigger('click')
    await flushPromises()
    const emitted = wrapper.emitted('update')
    expect(emitted).toHaveLength(1)
    expect(emitted![0][0]).toBe(5)
  })

  it('キャンセルボタンで close イベントを発行する', async () => {
    const wrapper = mountModal()
    await findBtn(wrapper, 'キャンセル').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('モーダル背景クリックで close イベントを発行する', async () => {
    const wrapper = mountModal()
    await wrapper.find('.fixed').trigger('click.self')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('タイプを切り替えると説明文が変わる', async () => {
    const wrapper = mountModal()
    expect(wrapper.text()).toContain('HTTPステータスコードで死活監視')
    await findBtn(wrapper, 'DNS').trigger('click')
    expect(wrapper.text()).toContain('DNSレコードの解決可否を確認')
    await findBtn(wrapper, 'HTTP-PORT').trigger('click')
    expect(wrapper.text()).toContain('HTTPポートへの疎通確認（HTTP以外のTCPポートは非対応）')
  })

  it('push タイプに切り替えると URL 入力欄が非表示になる', async () => {
    const wrapper = mountModal()
    expect(wrapper.find('input[placeholder*="example.com"]').exists()).toBe(true)
    await findBtn(wrapper, 'PUSH').trigger('click')
    expect(wrapper.find('input[placeholder*="example.com"]').exists()).toBe(false)
  })

  it('push タイプに切り替えるとトークンが表示される', async () => {
    const wrapper = mountModal()
    await findBtn(wrapper, 'PUSH').trigger('click')
    expect(wrapper.text()).toContain('Pushトークン')
  })

  it('キーワードを追加して削除できる', async () => {
    const wrapper = mountModal()
    const tagInput = wrapper.find('input[placeholder*="タグ"]')
    await tagInput.setValue('production')
    await tagInput.trigger('keydown.enter')
    await flushPromises()
    expect(wrapper.text()).toContain('production')

    const removeBtn = wrapper.findAll('button').find(b => b.text() === '✕')!
    await removeBtn.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('production')
  })

  it('placeholder はタイプに応じて変わる', async () => {
    const wrapper = mountModal()
    expect(wrapper.find('input[placeholder*="https://"]').exists()).toBe(true)
    await findBtn(wrapper, 'DNS').trigger('click')
    expect(wrapper.find('input[placeholder="example.com"]').exists()).toBe(true)
    await findBtn(wrapper, 'HTTP-PORT').trigger('click')
    expect(wrapper.find('input[placeholder="example.com:5432"]').exists()).toBe(true)
    await findBtn(wrapper, 'WEBSOCKET').trigger('click')
    expect(wrapper.find('input[placeholder*="wss://"]').exists()).toBe(true)
  })

  it('全 input / select 要素が label または aria-label と関連付けられている', () => {
    const wrapper = mountModal()

    const labeledPairs = [
      { input: '#monitor-name', label: 'label[for="monitor-name"]' },
      { input: '#monitor-url', label: 'label[for="monitor-url"]' },
      { input: '#monitor-tags', label: 'label[for="monitor-tags"]' },
      { input: '#monitor-interval', label: 'label[for="monitor-interval"]' },
      { input: '#monitor-hash-mode', label: 'label[for="monitor-hash-mode"]' },
      { input: '#monitor-max-response', label: 'label[for="monitor-max-response"]' },
    ]
    for (const { input, label } of labeledPairs) {
      expect(wrapper.find(input).exists(), `missing input: ${input}`).toBe(true)
      expect(wrapper.find(label).exists(), `missing label: ${label}`).toBe(true)
    }

    // タイプ選択は button グループだが、role="radiogroup" + aria-label でラベル付け
    const typeGroup = wrapper.find('[role="radiogroup"]')
    expect(typeGroup.exists()).toBe(true)
    expect(typeGroup.attributes('aria-label')).toBe('モニタータイプ')
    const typeButtons = typeGroup.findAll('[role="radio"]')
    expect(typeButtons).toHaveLength(7)
    for (const btn of typeButtons) {
      expect(btn.attributes('aria-checked')).toBeDefined()
    }
  })

  it('keyword タイプの入力欄にラベルがある', async () => {
    const wrapper = mountModal()
    await findBtn(wrapper, 'KEYWORD').trigger('click')
    expect(wrapper.find('label[for="monitor-keyword"]').exists()).toBe(true)
    expect(wrapper.find('#monitor-keyword').exists()).toBe(true)
  })

  it('重複した id 属性を持つ要素がない', () => {
    const wrapper = mountModal()
    const ids = wrapper.findAll('[id]').map(el => el.attributes('id'))
    const uniqueIds = new Set(ids)
    expect(uniqueIds.size).toBe(ids.length)
  })

  it('json_query タイプの入力欄にラベルがある', async () => {
    const wrapper = mountModal()
    await findBtn(wrapper, 'JSON_QUERY').trigger('click')
    expect(wrapper.find('label[for="monitor-json-path"]').exists()).toBe(true)
    expect(wrapper.find('#monitor-json-path').exists()).toBe(true)
    expect(wrapper.find('label[for="monitor-expected-value"]').exists()).toBe(true)
    expect(wrapper.find('#monitor-expected-value').exists()).toBe(true)
  })
})
