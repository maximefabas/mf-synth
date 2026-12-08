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

export const SYNTH_MODULE_KINDS = ['master', 'keyboard', 'oscillator', 'poly-oscillator', 'channel', 'merger', 'splitter', 'amplifier', 'clipper', 'envelope', 'cv-to-numeric', 'numeric-to-cv', 'gate-to-numeric', 'numeric-to-gate', 'math', 'visualizer'] as const

export type SynthModuleKind = (typeof SYNTH_MODULE_KINDS)[number]

export const SYNTH_MODULE_TITLES: Record<SynthModuleKind, string> = {
  master: 'Master',
  keyboard: 'Keyboard',
  oscillator: 'Oscillator',
  'poly-oscillator': 'Poly oscillator',
  channel: 'Channel',
  merger: 'Merger',
  splitter: 'Splitter',
  amplifier: 'Amplifier',
  clipper: 'Clipper',
  envelope: 'Envelope',
  'cv-to-numeric': 'CV -> Numeric',
  'numeric-to-cv': 'Numeric -> CV',
  'gate-to-numeric': 'Gate -> Numeric',
  'numeric-to-gate': 'Numeric -> Gate',
  math: 'Math',
  visualizer: 'Visualizer'
}

/** The rack holds exactly one master, placed before anything else and never removed, so
 * it is the one kind the add-a-module menu does not offer. */
export const PLACEABLE_SYNTH_MODULE_KINDS = SYNTH_MODULE_KINDS
  .filter((kind): kind is SynthModuleKind => kind !== 'master')

/** What a cable carries, and the whole of what makes two ports compatible. A `signal`
 * is a Web Audio stream `connect()` reaches — audio or control rate, the distinction
 * being one of use rather than of kind. The other two are JS events no `connect()` call
 * can carry: a `note-stream` is a whole keyboard's worth of notes, left for the
 * receiver to allocate, where a `gate` is one voice going down and up. */
export type SignalKind = 'signal' | 'note-stream' | 'gate' | 'numeric'

/** What a cable is made of, which is coarser than what a port accepts: `signal` and
 * `event` are the two substances, and the three signal kinds fall into them. The signal
 * kind decides what may be plugged in; the cable kind decides how the wire is drawn. */
export type CableKind = 'signal' | 'event' | 'numeric'

export function cableKindOf (signalKind: SignalKind): CableKind {
  if (signalKind === 'signal') return 'signal'
  if (signalKind === 'numeric') return 'numeric'
  return 'event'
}

/** An in port is drawn as whatever its first acceptance is, which is the only one that
 * differs in practice — nothing accepts two kinds that are drawn apart. */
export function cableKindAcceptedBy (accepts: SignalKind[]): CableKind {
  const [firstAccepted] = accepts
  return firstAccepted === undefined ? 'signal' : cableKindOf(firstAccepted)
}

export type OutPortDescription = {
  id: string
  signalKind: SignalKind
}

export type InPortDescription = {
  id: string
  accepts: SignalKind[]
}

/** What a module tells the artboard about its own ports. A port list is not fixed per
 * kind — a keyboard's voice count decides how many outs it has — so the artboard learns
 * it from the module rather than declaring it. */
export type OutBandDescription = {
  ports: OutPortDescription[]
  /** Ports and the band's reading divide its width between them, so what places a jack
   * is the column count rather than the port count. */
  columnCount: number
}

export type ModulePortLayout = {
  outBands: OutBandDescription[]
  inPorts: InPortDescription[]
  /** In ports that sit in a control row rather than in a band of their own. They accept
   * cables like any other; what differs is only that their place is measured instead of
   * counted off the bands. */
  controlPorts: InPortDescription[]
}

export const EMPTY_MODULE_PORT_LAYOUT: ModulePortLayout = {
  outBands: [],
  inPorts: [],
  controlPorts: []
}

/** Named against `input`, since that is what it answers: a module's one general-purpose
 * way out, as `input` is its one way in. */
export const OUTPUT_PORT_ID = 'output'
export const OUTPUT_PORT_NAME = 'output'

export function isSynthModuleKind (value: string): value is SynthModuleKind {
  return SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}

export function isPlaceableSynthModuleKind (value: string): value is SynthModuleKind {
  return PLACEABLE_SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}
