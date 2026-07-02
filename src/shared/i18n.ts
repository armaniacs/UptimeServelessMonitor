/**
 * Thin wrapper around chrome.i18n.getMessage().
 *
 * Falls back to the key itself when chrome.i18n is unavailable (e.g. unit tests
 * or non-extension contexts) so components can render without crashing.
 */
export function t(key: string, substitutions?: string | string[]): string {
  if (typeof chrome !== 'undefined' && chrome.i18n?.getMessage) {
    return chrome.i18n.getMessage(key, substitutions) || key
  }
  return key
}
