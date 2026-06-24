type CheckResult = { status: 0 | 1; ping_ms: number; message: string }
type Checker = () => Promise<CheckResult>

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export async function checkWithRetry(
  checker: Checker,
  maxAttempts: number,
  retryDelayMs: number
): Promise<CheckResult> {
  let lastResult: CheckResult = { status: 0, ping_ms: 0, message: '' }

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelayMs)
    }
    lastResult = await checker()
    if (lastResult.status === 1) {
      return lastResult
    }
  }

  return lastResult
}
