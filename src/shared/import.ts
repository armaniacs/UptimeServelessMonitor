import { normalizeMonitorType } from './types'
import type { Monitor, UshConfig } from './types'

interface ImportData {
  monitors: Omit<Monitor, 'id'>[]
  ush?: UshConfig
}

export function parseImportJson(json: string): ImportData {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new Error('無効なJSONです')
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Error('無効なファイル形式です')
  const obj = parsed as Record<string, unknown>
  if (!('schema' in obj)) throw new Error('schema フィールドがありません')
  if (obj.schema !== '1') throw new Error(`未対応の schema バージョンです: ${String(obj.schema)}`)
  if (!('monitors' in obj) || !Array.isArray(obj['monitors'])) throw new Error('monitors フィールドが不正です')

  const monitors = (obj['monitors'] as Monitor[]).map(({ id: _id, ...rest }) => ({
    ...rest,
    type: normalizeMonitorType(rest.type),
  }))
  const ush = obj['ush'] as UshConfig | undefined

  return { monitors, ush }
}
