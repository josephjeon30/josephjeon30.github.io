// The page scripts in this folder are plain JavaScript; each exports one function.
declare module '@/lib/pages/*.js' {
  /** Wire up the page. Call once, after its markup is on screen. */
  export function init(): void
}
