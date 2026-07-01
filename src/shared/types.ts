export type MonitorType = 'http' | 'dns' | 'tcp' | 'keyword' | 'json_query' | 'websocket' | 'push'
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
  keyword?: string
  keyword_absent?: boolean  // true = キーワードが「ない」ときUP
  json_path?: string
  expected_value?: string
  tags?: string[]
  push_token?: string  // push タイプのみ使用
}

export interface Heartbeat {
  id?: number
  monitor_id: number
  status: 0 | 1
  ping_ms: number
  message: string
  time: number
}

export interface Maintenance {
  id?: number
  title: string
  monitor_ids: number[]   // 空配列 = 全モニター対象
  type: 'recurring' | 'once'
  // recurring の場合
  weekdays?: number[]         // 0=日, 1=月, ..., 6=土
  start_time?: string         // "HH:MM" 形式（例: "02:00"）
  duration_minutes?: number   // 継続時間（分）
  // once の場合
  start_at?: number           // Unix ms
  end_at?: number             // Unix ms
}

export interface UshConfig {
  endpoint: string
  api_key: string
}

export type RetentionMode = 'compact' | 'extended'

export type ChartLineWidth = 1 | 3 | 5

export interface AppSettings {
  ush?: UshConfig
  doh_provider: string
  doh_enabled: boolean
  notify_re_alert_minutes: number   // 0 = 毎回通知
  notify_on_recovery: boolean
  retention_mode: RetentionMode
  chart_line_width: ChartLineWidth
}

export const DEFAULT_SETTINGS: AppSettings = {
  doh_provider: 'https://cloudflare-dns.com/dns-query',
  doh_enabled: true,
  notify_re_alert_minutes: 0,
  notify_on_recovery: true,
  retention_mode: 'extended',
  chart_line_width: 3,
}
