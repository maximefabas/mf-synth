import type { ToneOscillatorType } from 'tone'

/** The four basic shapes, before any partial count, fat/am/fm prefix or pulse variant.
 * Narrowed out of Tone's own union, so dropping one on its side breaks the build here. */
export type BasicOscillatorType = Extract<ToneOscillatorType, 'sine' | 'square' | 'sawtooth' | 'triangle'>

export const BASIC_OSCILLATOR_TYPES: BasicOscillatorType[] = ['sine', 'square', 'sawtooth', 'triangle']

export function isBasicOscillatorType (value: string): value is BasicOscillatorType {
  return BASIC_OSCILLATOR_TYPES.includes(value as BasicOscillatorType)
}

/** What the oscillator's own `type` control offers. `custom` is not a waveform but a
 * mode: it means the shape comes from `partials` instead of a named curve. */
export const OSCILLATOR_TYPE_CHOICES = [...BASIC_OSCILLATOR_TYPES, 'custom'] as const

export type OscillatorTypeChoice = BasicOscillatorType | 'custom'

export function isOscillatorTypeChoice (value: string): value is OscillatorTypeChoice {
  return (OSCILLATOR_TYPE_CHOICES as readonly string[]).includes(value)
}

/** Tone accepts 1 to 32 partials, and reads 0 as « as many as the waveform needs ». */
export const MAX_PARTIAL_COUNT = 32

export const SYNTH_MODULE_KINDS = ['keyboard-listener', 'oscillator', 'channel'] as const

export type SynthModuleKind = (typeof SYNTH_MODULE_KINDS)[number]

export const SYNTH_MODULE_TITLES: Record<SynthModuleKind, string> = {
  'keyboard-listener': 'Keyboard listener',
  oscillator: 'Oscillator',
  channel: 'Channel'
}

/** What each kind exposes as a drivable input, in the order its bands are stacked.
 * Declared here rather than inside a module because the canvas needs the order to know
 * where a cable lands, and the module needs it to label the bands. */
export const SYNTH_MODULE_IN_PORT_IDS: Record<SynthModuleKind, string[]> = {
  'keyboard-listener': [],
  oscillator: ['frequency', 'detune', 'volume'],
  channel: ['input']
}

export const MAIN_OUT_PORT_NAME = 'main out'

export function isSynthModuleKind (value: string): value is SynthModuleKind {
  return SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}
