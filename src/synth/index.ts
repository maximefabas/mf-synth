import type { ToneOscillatorType } from 'tone'
import type { ControlScale } from '../control-scale/index.js'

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

/** **Ten octaves, 20 Hz to 20480**, which is the audible range and nothing besides: the
 * bottom is where pitch stops being heard as pitch and the top is past where anyone
 * hears at all. Exponential, so equal travel is equal multiplication — and since full
 * scale spans two units over ten octaves, **a fifth of the scale is exactly one
 * octave**, whether it arrives down a cable or under a finger. */
export const OSCILLATOR_FREQUENCY_SCALE: ControlScale = {
  min: 20,
  max: 20480,
  curve: 'exponential',
  step: 1,
  unit: 'Hz'
}

export const SYNTH_MODULE_KINDS = ['master', 'keyboard', 'vco', 'poly-vco', 'lfo', 'noise', 'vcf', 'poly-vcf', 'channel', 'merger', 'splitter', 'vca', 'poly-vca', 'clipper', 'envelope', 'poly-envelope', 'delay', 'reverb', 'compressor', 'limiter', 'math', 'scope'] as const

export type SynthModuleKind = (typeof SYNTH_MODULE_KINDS)[number]

export const SYNTH_MODULE_TITLES: Record<SynthModuleKind, string> = {
  master: 'Master',
  keyboard: 'Keyboard',
  vco: 'VCO',
  'poly-vco': 'Poly VCO',
  lfo: 'LFO',
  noise: 'Noise',
  vcf: 'VCF',
  'poly-vcf': 'Poly VCF',
  channel: 'Channel',
  merger: 'Merger',
  splitter: 'Splitter',
  vca: 'VCA',
  'poly-vca': 'Poly VCA',
  clipper: 'Clipper',
  envelope: 'Envelope',
  'poly-envelope': 'Poly Envelope',
  delay: 'Delay',
  reverb: 'Reverb',
  compressor: 'Compressor',
  limiter: 'Limiter',
  math: 'Math',
  scope: 'Scope'
}

/** The rack holds exactly one master, placed before anything else and never removed, so
 * it is the one kind the add-a-module menu does not offer. */
export const PLACEABLE_SYNTH_MODULE_KINDS = SYNTH_MODULE_KINDS
  .filter((kind): kind is SynthModuleKind => kind !== 'master')

/** What a cable carries, and the whole of what makes two ports compatible. A `signal` is
 * a Web Audio stream `connect()` reaches — audio or control rate, the distinction being
 * one of use rather than of kind — and **a gate is one of those**: a voltage read against
 * zero by whoever receives it, which is all a gate has ever been. A `note-stream` is the
 * one thing no `connect()` call can carry: a whole keyboard's worth of notes, left for
 * the receiver to allocate.
 *
 * **There were three, and `numeric` went on 2026-12-09** — a plain number on a wire,
 * which stopped having anything to carry once every parameter took a voltage. So a
 * cable is a voltage or it is a note stream, and nothing else. */
export type SignalKind = 'signal' | 'note-stream'

/** What a cable is made of. A bijection with `SignalKind` since the gate pass, and kept
 * apart from it for the same reason as then: the signal kind decides what may be plugged
 * in, the cable kind decides how the wire is drawn, and a second event kind would make
 * them differ again. */
export type CableKind = 'signal' | 'event'

export function cableKindOf (signalKind: SignalKind): CableKind {
  return signalKind === 'signal' ? 'signal' : 'event'
}

/** An in port is drawn as whatever its first acceptance is. One port accepts two kinds
 * drawn apart — an `Envelope`'s gate takes a voltage or a note stream — and it is listed
 * signal first, since that is what it mostly carries. */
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
  /** How many equal columns the band's ports divide its width into. */
  columnCount: number
}

export type InBandDescription = {
  ports: InPortDescription[]
  /** How many equal columns the band's ports divide its width into. */
  columnCount: number
}

export type ModulePortLayout = {
  outBands: OutBandDescription[]
  inBands: InBandDescription[]
  /** In ports that sit in a control row rather than in a band of their own. They accept
   * cables like any other; what differs is only that their place is measured instead of
   * counted off the bands. */
  controlPorts: InPortDescription[]
}

export const EMPTY_MODULE_PORT_LAYOUT: ModulePortLayout = {
  outBands: [],
  inBands: [],
  controlPorts: []
}

/** Every in port a module has, its bands' and its control rows' alike. */
export function inPortDescriptionsOf (layout: ModulePortLayout): InPortDescription[] {
  return [...layout.inBands.flatMap(inBand => inBand.ports), ...layout.controlPorts]
}

/** Named against `input`, since that is what it answers: a module's one general-purpose
 * way out, as `input` is its one way in. */
export const OUTPUT_PORT_ID = 'output'
export const OUTPUT_PORT_NAME = 'output'

/** How far a module whose jacks grow with use looks for a cable. */
const MAX_GROWING_PORT_COUNT = 32

/** **One free past the last in use**, read straight off the cables rather than grown one
 * port per render: a patch landing — or the opening board — plugs a cable into the fourth
 * voice before that voice exists, and the artboard prunes a cable whose port a module has
 * not declared. A gap left in the middle stays a gap. */
export function growingPortCountOf (isUsedAt: (portIndex: number) => boolean): number {
  let lastUsedIndex = -1
  for (let portIndex = 0; portIndex < MAX_GROWING_PORT_COUNT; portIndex += 1) {
    if (isUsedAt(portIndex)) lastUsedIndex = portIndex
  }
  return Math.min(lastUsedIndex + 2, MAX_GROWING_PORT_COUNT)
}

export function isSynthModuleKind (value: string): value is SynthModuleKind {
  return SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}

export function isPlaceableSynthModuleKind (value: string): value is SynthModuleKind {
  return PLACEABLE_SYNTH_MODULE_KINDS.includes(value as SynthModuleKind)
}
