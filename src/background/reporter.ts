import type { Heartbeat, Monitor, UshConfig } from '@/shared/types'
import { hashUrl } from '@/shared/hash'

type ProbeType = 'usm' | 'usp'

export interface ReportEntry {
  monitor: Monitor
  heartbeat: Omit<Heartbeat, 'id'>
}

export async function sendReport(
  ush: UshConfig,
  monitor: Monitor,
  heartbeat: Heartbeat,
  probeType: ProbeType
): Promise<void> {
  try {
    const urlHash = await hashUrl(monitor.url, monitor.hash_mode)
    const body = {
      schema: '1',
      probe_type: probeType,
      timestamp: Math.floor(heartbeat.time / 1000),
      monitors: [
        {
          url_hash: urlHash,
          hash_mode: monitor.hash_mode,
          monitor_type: monitor.type,
          status: heartbeat.status,
          ping_ms: heartbeat.ping_ms,
          message: heartbeat.message,
        },
      ],
    }

    await fetch(`${ush.endpoint}/v1/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ush.api_key}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    // USH送信失敗は監視処理に影響させない
  }
}

/**
 * Send multiple monitor results in a single batch POST to USH.
 * This reduces the number of HTTP requests from N per cycle to 1 per cycle.
 */
export async function sendBatchReport(
  ush: UshConfig,
  entries: ReportEntry[],
  probeType: ProbeType
): Promise<void> {
  if (entries.length === 0) return

  try {
    const monitors = await Promise.all(
      entries.map(async ({ monitor, heartbeat }) => ({
        url_hash: await hashUrl(monitor.url, monitor.hash_mode),
        hash_mode: monitor.hash_mode,
        monitor_type: monitor.type,
        status: heartbeat.status,
        ping_ms: heartbeat.ping_ms,
        message: heartbeat.message,
      }))
    )

    const body = {
      schema: '1',
      probe_type: probeType,
      timestamp: Math.floor(entries[0].heartbeat.time / 1000),
      monitors,
    }

    await fetch(`${ush.endpoint}/v1/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ush.api_key}`,
      },
      body: JSON.stringify(body),
    })
  } catch {
    // USH送信失敗は監視処理に影響させない
  }
}
