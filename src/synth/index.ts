/** Tone.js' `BasicOscillatorType`, restated here until `tone` is a dependency — the
 * four shapes it exposes before any partial count, fat/am/fm prefix or pulse variant. */
export const BASIC_OSCILLATOR_TYPES = ['sine', 'square', 'sawtooth', 'triangle']

export const SYNTH_MODULE_KINDS = ['oscillator', 'channel'] as const

export type SynthModuleKind = (typeof SYNTH_MODULE_KINDS)[number]

export const SYNTH_MODULE_TITLES: Record<SynthModuleKind, string> = {
  oscillator: 'Oscillator',
  channel: 'Channel'
}

export function isSynthModuleKind (value: string): value is SynthModuleKind {
  return SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}
