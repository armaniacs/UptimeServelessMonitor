export type OverallStatus = 'operational' | 'partial_outage' | 'major_outage'

export function computeOverallStatus(
  monitors: { id?: number }[],
  latestHeartbeats: Map<number, { status: 0 | 1 }>
): OverallStatus {
  if (monitors.length === 0) return 'operational'

  const downCount = monitors.filter(m =>
    m.id != null && (latestHeartbeats.get(m.id!)?.status ?? 1) === 0
  ).length

  if (downCount === 0) return 'operational'
  if (downCount < monitors.length) return 'partial_outage'
  return 'major_outage'
}
