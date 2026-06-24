import type { Monitor, UshConfig } from './types'

interface ExportData {
  schema: '1'
  ush?: UshConfig
  monitors: Monitor[]
}

export function buildExportJson(monitors: Monitor[], ush?: UshConfig): ExportData {
  const data: ExportData = { schema: '1', monitors }
  if (ush) data.ush = ush
  return data
}
