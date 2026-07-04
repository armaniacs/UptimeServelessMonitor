import type { Monitor } from './types'

export function filterByTag(monitors: Monitor[], tag: string | null): Monitor[] {
  if (tag === null) return monitors
  return monitors.filter(m => (m.tags ?? []).includes(tag))
}

export function collectAllTags(monitors: Monitor[]): string[] {
  const set = new Set<string>()
  for (const m of monitors) {
    for (const t of m.tags ?? []) set.add(t)
  }
  return [...set].sort()
}
