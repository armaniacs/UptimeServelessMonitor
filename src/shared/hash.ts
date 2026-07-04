import type { HashMode } from './types'

export async function hashUrl(url: string, mode: HashMode): Promise<string> {
  const input = extractHashInput(url, mode)
  const encoded = new TextEncoder().encode(input)
  const buffer = await crypto.subtle.digest('SHA-256', encoded)
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

function extractHashInput(url: string, mode: HashMode): string {
  if (mode === 'path') return url

  try {
    const parsed = new URL(url.includes('://') ? url : `https://${url}`)
    if (mode === 'fqdn') return parsed.hostname
    // domain: 末尾2ラベルのみ (sub.example.com → example.com)
    const parts = parsed.hostname.split('.')
    return parts.length > 2 ? parts.slice(-2).join('.') : parsed.hostname
  } catch {
    return url
  }
}
