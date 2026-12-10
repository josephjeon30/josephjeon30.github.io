/** A theme color as the browser resolved it, for canvas and WebGL code that cannot use CSS variables. */
export function themeColor(name: 'page' | 'ink' | 'muted' | 'accent' | 'rule' | 'well' | 'dim' | 'sky' | 'leaf'): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim()
}
