import type { Heartbeat, Monitor, UshConfig } from '@/shared/types'
import { hashUrl } from '@/shared/hash'

type ProbeType = 'usm' | 'usp'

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
