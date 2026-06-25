export function isRecovery(prevStatus: 0 | 1, newStatus: 0 | 1): boolean {
  return prevStatus === 0 && newStatus === 1
}

export function shouldNotify(lastNotifiedAt: number | null, reAlertMinutes: number, now: number): boolean {
  if (lastNotifiedAt === null) return true
  if (reAlertMinutes === 0) return true
  return now - lastNotifiedAt >= reAlertMinutes * 60_000
}
