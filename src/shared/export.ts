import type { Monitor, UshConfig } from './types'

interface ExportMonitor extends Omit<Monitor, 'push_token'> {
  push_token?: never
}

interface ExportUshConfig extends Omit<UshConfig, 'api_key'> {
  api_key?: never
}

interface ExportData {
  schema: '1'
  ush?: ExportUshConfig
  monitors: ExportMonitor[]
}

export function buildExportJson(monitors: Monitor[], ush?: UshConfig): ExportData {
  // Security: exclude credentials from exports so that exported files can be
  // shared or stored without leaking secrets. This breaks the export/import
  // round-trip for push tokens and USH API keys; users must re-enter them.
  const safeMonitors: ExportMonitor[] = monitors.map(({ push_token, ...rest }) => rest)
  const data: ExportData = { schema: '1', monitors: safeMonitors }
  if (ush) {
    const { api_key, ...rest } = ush
    data.ush = rest
  }
  return data
}
