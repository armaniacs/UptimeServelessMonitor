import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import SettingsPanel from '@/dashboard/components/SettingsPanel.vue'
import { DEFAULT_SETTINGS } from '@/shared/types'
import { createChromeMock } from '../helpers/chrome-mock'

// jsdom は Blob.text() / File.text() を実装していないため、FileReader で代替する
if (!Blob.prototype.text) {
  Blob.prototype.text = function () {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(this)
    })
  }
}

let storageData: Record<string, unknown> = {}
let setCalls: Array<Record<string, unknown>> = []

function findBtn(wrapper: ReturnType<typeof mount>, text: string) {
  return wrapper.findAll('button').find(b => b.text().includes(text))!
}

vi.mock('@/db/sqlite-client', () => ({
  sqliteClient: {
    monitorsGetAll: vi.fn(() => Promise.resolve([])),
    monitorsImport: vi.fn(() => Promise.resolve({ count: 0 })),
    dbPurge: vi.fn(() => Promise.resolve()),
  },
}))

describe('SettingsPanel', () => {
  beforeEach(() => {
    storageData = {}
    setCalls = []
    ;(globalThis as any).chrome = createChromeMock({
      storage: {
        local: {
          get: vi.fn((_key: string, callback: (result: Record<string, unknown>) => void) => {
            callback({ settings: storageData['settings'] })
          }),
          set: vi.fn((obj: Record<string, unknown>) => { setCalls.push(obj); return Promise.resolve() }),
          clear: vi.fn(() => { storageData = {}; return Promise.resolve() }),
        },
      },
      runtime: {
        getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
        sendMessage: vi.fn(() => Promise.resolve()),
      },
    })
  })

  afterEach(() => { vi.restoreAllMocks() })

  it('マウント時にデフォルト設定を読み込む', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('設定')
    expect(wrapper.text()).toContain('DNS over HTTPS')
    expect(wrapper.text()).toContain('通知設定')
  })

  it('既存の設定がある場合はフォームに反映する', async () => {
    storageData['settings'] = { ...DEFAULT_SETTINGS, doh_enabled: false, retention_mode: 'compact' }
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()

    const dohCheckbox = wrapper.find('input[type="checkbox"]')
    expect((dohCheckbox.element as HTMLInputElement).checked).toBe(false)
    // compact ラジオボタンが選択されている
    const compactRadio = wrapper.find('input[type="radio"][value="compact"]')
    expect((compactRadio.element as HTMLInputElement).checked).toBe(true)
  })

  it('設定を保存する', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, '設定を保存').trigger('click')
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0].settings).toMatchObject({ doh_enabled: true, retention_mode: 'extended' })
  })

  it('保存後に「保存しました」表示に変わる', async () => {
    vi.useFakeTimers()
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, '設定を保存').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('保存しました')
    await vi.advanceTimersByTimeAsync(2500)
    await flushPromises()
    expect(wrapper.text()).toContain('設定を保存')
    vi.useRealTimers()
  })

  it('close イベントを発行する', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const closeBtn = wrapper.findAll('button').find(b => b.text().includes('✕'))!
    await closeBtn.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('USH エンドポイントと API キーを入力して保存すると USH 設定が保存される', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const inputs = wrapper.findAll('input')
    const endpointInput = inputs.find(i => (i.element as HTMLInputElement).placeholder === 'https://your.ush.example.com')!
    const apiKeyInput = inputs.find(i => (i.element as HTMLInputElement).type === 'password')!
    await endpointInput.setValue('https://ush.example.com')
    await apiKeyInput.setValue('my-api-key')
    await findBtn(wrapper, '設定を保存').trigger('click')
    expect(setCalls[0].settings).toMatchObject({ ush: { endpoint: 'https://ush.example.com', api_key: 'my-api-key' } })
  })

  it('USH 未入力では USH 設定が保存されない', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, '設定を保存').trigger('click')
    expect(setCalls[0].settings).not.toHaveProperty('ush')
  })

  it('データ保持ポリシーのラジオボタンを切り替えられる', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await wrapper.find('input[type="radio"][value="compact"]').setValue(true)
    await findBtn(wrapper, '設定を保存').trigger('click')
    expect(setCalls[0].settings).toMatchObject({ retention_mode: 'compact' })
  })

  it('ステータスページを開くボタンがある', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('ステータスページを開く')
  })

  it('ステータスページを開くボタンを押すと window.open が呼ばれる', async () => {
    vi.spyOn(window, 'open').mockImplementation(() => null)
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, 'ステータスページを開く').trigger('click')
    expect(chrome.runtime.getURL).toHaveBeenCalledWith('src/status/index.html')
    expect(window.open).toHaveBeenCalledWith('chrome-extension://test/src/status/index.html', '_blank')
  })

  it('全データを削除ボタンがある', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('全データを削除')
  })

  it('エクスポートボタンがある', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('エクスポート')
  })

  it('インポートボタンがある', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('インポート')
  })

  it('全データ削除確認後にストレージクリア・closeイベントが発行される', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, '全データを削除').trigger('click')
    await flushPromises()
    expect(sqliteClient.dbPurge).toHaveBeenCalled()
    expect(chrome.storage.local.clear).toHaveBeenCalled()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('全データ削除確認をキャンセルすると何も実行されない', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    vi.spyOn(window, 'confirm').mockImplementation(() => false)
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, '全データを削除').trigger('click')
    await flushPromises()
    expect(sqliteClient.dbPurge).not.toHaveBeenCalled()
    expect(chrome.storage.local.clear).not.toHaveBeenCalled()
    expect(wrapper.emitted('close')).toBeFalsy()
  })

  it('USH設定がストレージにある場合はフォームに反映する', async () => {
    storageData['settings'] = { ...DEFAULT_SETTINGS, ush: { endpoint: 'https://ush.example.com', api_key: 'my-key' } }
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const inputs = wrapper.findAll('input')
    const endpointInput = inputs.find(i => (i.element as HTMLInputElement).placeholder === 'https://your.ush.example.com')!
    const apiKeyInput = inputs.find(i => (i.element as HTMLInputElement).type === 'password')!
    expect((endpointInput.element as HTMLInputElement).value).toBe('https://ush.example.com')
    expect((apiKeyInput.element as HTMLInputElement).value).toBe('my-key')
  })

  it('エクスポートボタンを押すとモニター一覧を取得しダウンロードが実行される', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    ;(sqliteClient.monitorsGetAll as any).mockResolvedValue([{ id: 'm1', name: 'Test', type: 'http', url: 'https://example.com' }])
    URL.createObjectURL = vi.fn(() => 'blob:mock')
    URL.revokeObjectURL = vi.fn()
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, 'エクスポート').trigger('click')
    await flushPromises()
    expect(sqliteClient.monitorsGetAll).toHaveBeenCalledTimes(1)
    expect(URL.createObjectURL).toHaveBeenCalled()
    expect(URL.revokeObjectURL).toHaveBeenCalled()
  })

  it('エクスポートデータにUSH設定が含まれる', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    ;(sqliteClient.monitorsGetAll as any).mockResolvedValue([])
    URL.createObjectURL = vi.fn(() => 'blob:mock')
    URL.revokeObjectURL = vi.fn()
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const inputs = wrapper.findAll('input')
    const endpointInput = inputs.find(i => (i.element as HTMLInputElement).placeholder === 'https://your.ush.example.com')!
    const apiKeyInput = inputs.find(i => (i.element as HTMLInputElement).type === 'password')!
    await endpointInput.setValue('https://ush.example.com')
    await apiKeyInput.setValue('key-123')
    await findBtn(wrapper, 'エクスポート').trigger('click')
    await flushPromises()
    expect(sqliteClient.monitorsGetAll).toHaveBeenCalledTimes(1)
    const blobArg = URL.createObjectURL.mock.calls[0][0]
    expect(blobArg).toBeInstanceOf(Blob)
    const text = await blobArg.text()
    const parsed = JSON.parse(text)
    expect(parsed).toHaveProperty('ush')
    expect(parsed.ush).toEqual({ endpoint: 'https://ush.example.com' })
  })

  it('インポートボタンを押してJSONファイルを選択するとモニターがインポートされる', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    window.alert = vi.fn()
    let fileInput: HTMLInputElement | null = null
    const origCE = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCE(tag)
      if (tag === 'input') fileInput = el as HTMLInputElement
      return el
    })
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, 'インポート').trigger('click')
    await flushPromises()
    expect(fileInput).not.toBeNull()
    expect(fileInput!.type).toBe('file')
    expect(fileInput!.accept).toBe('.json')
    const file = new File([JSON.stringify({ monitors: [{ id: 'm1', name: 'Imported', type: 'http', url: 'https://example.com' }], schema: '1' })], 'config.json', { type: 'application/json' })
    Object.defineProperty(fileInput!, 'files', { value: [file] as unknown as FileList, configurable: true })
    fileInput!.onchange!({} as Event)
    await vi.waitFor(() => {
      expect(sqliteClient.monitorsImport).toHaveBeenCalled()
    })
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'run-now' })
  })

  it('不正なJSONファイルを選択するとエラーアラートが表示される', async () => {
    window.alert = vi.fn()
    let fileInput: HTMLInputElement | null = null
    const origCE = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCE(tag)
      if (tag === 'input') fileInput = el as HTMLInputElement
      return el
    })
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, 'インポート').trigger('click')
    await flushPromises()
    const file = new File(['not valid json'], 'bad.json', { type: 'application/json' })
    Object.defineProperty(fileInput!, 'files', { value: [file] as unknown as FileList, configurable: true })
    fileInput!.onchange!({} as Event)
    await vi.waitFor(() => {
      expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('インポートエラー'))
    })
  })

  it('グラフ線太さのセレクトボックスが表示される', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    expect(wrapper.text()).toContain('グラフ線太さ')
    const select = wrapper.find('select')
    expect(select.exists()).toBe(true)
  })

  it('グラフ線太さのデフォルト値は 3 である', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const selects = wrapper.findAll('select')
    const lineWidthSelect = selects.find(s => {
      const options = s.findAll('option')
      return options.some(o => o.text().includes('標準'))
    })
    expect(lineWidthSelect).toBeDefined()
    expect((lineWidthSelect!.element as HTMLSelectElement).value).toBe('3')
  })

  it('グラフ線太さを変更して保存すると chart_line_width が保存される', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    const selects = wrapper.findAll('select')
    const lineWidthSelect = selects.find(s => {
      const options = s.findAll('option')
      return options.some(o => o.text().includes('標準'))
    })!
    await lineWidthSelect.setValue('5')
    await findBtn(wrapper, '設定を保存').trigger('click')
    expect(setCalls[0].settings).toMatchObject({ chart_line_width: 5 })
  })

  it('全 input / select 要素が label または aria-label と関連付けられている', async () => {
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()

    const labeledPairs = [
      { input: '#settings-realert-interval', label: 'label[for="settings-realert-interval"]' },
      { input: '#settings-chart-line-width', label: 'label[for="settings-chart-line-width"]' },
    ]
    for (const { input, label } of labeledPairs) {
      expect(wrapper.find(input).exists(), `missing input: ${input}`).toBe(true)
      expect(wrapper.find(label).exists(), `missing label: ${label}`).toBe(true)
    }

    const ariaInputs = [
      { id: '#settings-doh-provider', label: 'DoH プロバイダー' },
      { id: '#settings-ush-endpoint', label: 'USH エンドポイント' },
      { id: '#settings-ush-api-key', label: 'USH API キー' },
    ]
    for (const { id, label } of ariaInputs) {
      const input = wrapper.find(id)
      expect(input.exists(), `missing input: ${id}`).toBe(true)
      expect(input.attributes('aria-label'), `missing aria-label: ${id}`).toBe(label)
    }
  })

  it('USH設定を含むJSONファイルをインポートするとUSH設定が保存される', async () => {
    const { sqliteClient } = await import('@/db/sqlite-client')
    window.alert = vi.fn()
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    let fileInput: HTMLInputElement | null = null
    const origCE = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCE(tag)
      if (tag === 'input') fileInput = el as HTMLInputElement
      return el
    })
    const wrapper = mount(SettingsPanel, { shallow: true })
    await flushPromises()
    await findBtn(wrapper, 'インポート').trigger('click')
    await flushPromises()
    const file = new File([JSON.stringify({
      monitors: [{ id: 'm1', name: 'Test', type: 'http', url: 'https://example.com' }],
      schema: '1',
      ush: { endpoint: 'https://ush.example.com', api_key: 'import-key' },
    })], 'config.json', { type: 'application/json' })
    Object.defineProperty(fileInput!, 'files', { value: [file] as unknown as FileList, configurable: true })
    fileInput!.onchange!({} as Event)
    await vi.waitFor(() => {
      expect(sqliteClient.monitorsImport).toHaveBeenCalled()
    })
    await vi.waitFor(() => {
      expect(chrome.storage.local.set).toHaveBeenCalledWith(
        expect.objectContaining({ settings: expect.objectContaining({ ush: { endpoint: 'https://ush.example.com', api_key: 'import-key' } }) })
      )
    })
  })
})
