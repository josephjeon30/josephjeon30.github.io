export function createFeatureView(els: Record<string, HTMLCanvasElement>, hooks: { onStatus(text: string): void; onReadout(text: string): void; onRecording(on: boolean): void }): {
  showDemo(which: 'vowels' | 'sibilants'): void
  loadBytes(bytes: ArrayBuffer, name: string): Promise<void>
  record(): void
  play(): void
  setOptions(options: { nMels: number; nMfcc: number; preemph: boolean }): void
  destroy(): void
}
