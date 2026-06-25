export type MonitorType = 'http' | 'dns' | 'tcp'
export type HashMode = 'path' | 'fqdn' | 'domain'

export interface Monitor {
  id?: number
  name: string
  type: MonitorType
  url: string
  hash_mode: HashMode
  interval_sec: number
  active: boolean
  max_response_ms?: number  // 0 or undefined = 無制限
}

export interface Heartbeat {
  id?: number
  monitor_id: number
  status: 0 | 1
  ping_ms: number
  message: string
  time: number
}

export interface UshConfig {
  endpoint: string
  api_key: string
}

export interface AppSettings {
  ush?: UshConfig
  doh_provider: string
  doh_enabled: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  doh_provider: 'https://cloudflare-dns.com/dns-query',
  doh_enabled: true,
}
