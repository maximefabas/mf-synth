import type { ToneOscillatorType } from 'tone'

/** The four basic shapes, before any partial count, fat/am/fm prefix or pulse variant.
 * Narrowed out of Tone's own union, so dropping one on its side breaks the build here. */
export type BasicOscillatorType = Extract<ToneOscillatorType, 'sine' | 'square' | 'sawtooth' | 'triangle'>

export const BASIC_OSCILLATOR_TYPES: BasicOscillatorType[] = ['sine', 'square', 'sawtooth', 'triangle']

export function isBasicOscillatorType (value: string): value is BasicOscillatorType {
  return BASIC_OSCILLATOR_TYPES.includes(value as BasicOscillatorType)
}

export const SYNTH_MODULE_KINDS = ['keyboard-listener', 'oscillator', 'channel'] as const

export type SynthModuleKind = (typeof SYNTH_MODULE_KINDS)[number]

export const SYNTH_MODULE_TITLES: Record<SynthModuleKind, string> = {
  'keyboard-listener': 'Keyboard listener',
  oscillator: 'Oscillator',
  channel: 'Channel'
}

export function isSynthModuleKind (value: string): value is SynthModuleKind {
  return SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}
