const textEncoder = new TextEncoder()

/**
 * Constant-time string comparison.
 *
 * Uses a byte-wise XOR accumulator so that the comparison time does not depend
 * on where the strings first differ. The caller must ensure both inputs have
 * the same length (e.g., by comparing fixed-length hashes or by validating a
 * fixed token format); otherwise the early length check leaks that the inputs
 * differ in length.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const aBuf = textEncoder.encode(a)
  const bBuf = textEncoder.encode(b)
  if (aBuf.length !== bBuf.length) return false

  let diff = 0
  for (let i = 0; i < aBuf.length; i++) {
    diff |= aBuf[i] ^ bBuf[i]
  }
  return diff === 0
}
