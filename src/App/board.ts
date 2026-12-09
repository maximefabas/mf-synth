import { MAIN_INPUT_PORT_ID } from '../audio/strip.js'
import { randomCableColor } from '../cable-color/index.js'
import { voiceGatePortId, voicePitchPortId } from '../components/KeyboardModule/parameters.js'
import {
  voiceGatePortId as polyEnvelopeGatePortId,
  voiceOutputPortId as polyEnvelopeOutputPortId
} from '../components/PolyEnvelopeModule/index.js'
import { voiceGainPortId, voiceInputPortId } from '../components/PolyVcaModule/index.js'
import {
  voiceFrequencyPortId,
  voiceOutputPortId as polyVcoOutputPortId
} from '../components/PolyVcoModule/index.js'
import {
  MODULE_WIDTH,
  type PortDirection
} from '../components/SynthModule/index.js'
import { OUTPUT_PORT_ID, type SynthModuleKind } from '../synth/index.js'

export type PlacedModule = {
  id: string
  kind: SynthModuleKind
  x: number
  y: number
}

export type PortReference = {
  moduleId: string
  portId: string
}

export type Connection = {
  id: string
  source: PortReference
  destination: PortReference
  /** Drawn once, when the cable is made, and carried in the patch file from then on —
   * so a board looks the same the next time it is opened. */
  color: string
}

/** A cable is pulled from whichever end is clicked first, so what is held is an origin
 * and the direction it leaves by — only on landing does it sort itself into a source
 * and a destination. Its colour is drawn at the start of the pull rather than on
 * landing, so the wire in hand is already the wire that will settle. */
export type PendingConnection = {
  origin: PortReference
  originDirection: PortDirection
  pointerX: number
  pointerY: number
  color: string
}

/** The empty band the artboard keeps around what it holds: nothing is dragged closer
 * than this to the top or left edge, and the artboard grows to keep this much past the
 * module furthest right and furthest down. */
export const ARTBOARD_MARGIN = 40

export const MASTER_MODULE_ID = 'master'

/** **The board opens as a four-voice polyphonic synthesizer**: a keyboard of four voices
 * tunes a `Poly VCO` and opens a `Poly Envelope` voice by voice, each envelope opens its
 * voice of a `Poly VCA` the oscillator runs through, and the summed amplifier reaches the
 * master. Every module is placed where it stands rather than stacked, so the cables read
 * left to right. */
export const INITIAL_VOICE_COUNT = 4

export function initialModuleId (kind: SynthModuleKind): string {
  return kind === 'master' ? MASTER_MODULE_ID : `initial-${kind}`
}

function initialModule (kind: SynthModuleKind, x: number, y: number): PlacedModule {
  return { id: initialModuleId(kind), kind, x, y }
}

export const INITIAL_MODULES: PlacedModule[] = [
  initialModule('master', ARTBOARD_MARGIN, ARTBOARD_MARGIN),
  initialModule('poly-vco', 40, 232),
  initialModule('poly-vca', 480, 134),
  initialModule('poly-envelope', 908, 236),
  initialModule('keyboard', 465, 635)
]

/** What the opening modules hold on top of their own defaults, handed over as a loaded
 * patch would be: only the keyboard differs, by its voice count. */
export const INITIAL_MODULE_SETTINGS: Record<string, unknown> = {
  [initialModuleId('keyboard')]: { voiceCount: INITIAL_VOICE_COUNT }
}

function initialCable (
  sourceKind: SynthModuleKind,
  sourcePortId: string,
  destinationKind: SynthModuleKind,
  destinationPortId: string
): Connection {
  return {
    id: crypto.randomUUID(),
    source: { moduleId: initialModuleId(sourceKind), portId: sourcePortId },
    destination: { moduleId: initialModuleId(destinationKind), portId: destinationPortId },
    color: randomCableColor()
  }
}

/** Four cables per voice — pitch, gate, the oscillator into its amplifier and the
 * envelope onto its gain — and the summed amplifier into the master. */
export const INITIAL_CONNECTIONS: Connection[] = [
  ...Array.from({ length: INITIAL_VOICE_COUNT }, (unusedValue, voiceIndex) => [
    initialCable('keyboard', voicePitchPortId(voiceIndex), 'poly-vco', voiceFrequencyPortId(voiceIndex)),
    initialCable('keyboard', voiceGatePortId(voiceIndex), 'poly-envelope', polyEnvelopeGatePortId(voiceIndex)),
    initialCable('poly-vco', polyVcoOutputPortId(voiceIndex), 'poly-vca', voiceInputPortId(voiceIndex)),
    initialCable('poly-envelope', polyEnvelopeOutputPortId(voiceIndex), 'poly-vca', voiceGainPortId(voiceIndex))
  ]).flat(),
  initialCable('poly-vca', OUTPUT_PORT_ID, 'master', MAIN_INPUT_PORT_ID)
]

/** **The master holds the artboard's top-left corner and nothing else does.** It cannot
 * be dragged, and every other module stands below it or to its right: a position that
 * would reach into the master's corner is pushed out by whichever way is the shorter. */
export function positionClearOfMaster (
  position: { x: number, y: number },
  masterHeight: number
): { x: number, y: number } {
  const x = Math.max(ARTBOARD_MARGIN, position.x)
  const y = Math.max(ARTBOARD_MARGIN, position.y)
  const firstClearX = ARTBOARD_MARGIN + MODULE_WIDTH + ARTBOARD_MARGIN
  const firstClearY = ARTBOARD_MARGIN + masterHeight + ARTBOARD_MARGIN
  if (x >= firstClearX || y >= firstClearY) return { x, y }
  return firstClearX - x <= firstClearY - y
    ? { x: firstClearX, y }
    : { x, y: firstClearY }
}

/** A patch file carries the master's position like any other, so loading one puts it back
 * in its corner rather than trusting a file written before that was a rule. */
export function withMasterInCorner (placedModules: PlacedModule[]): PlacedModule[] {
  return placedModules.map(placedModule => placedModule.kind === 'master'
    ? { ...placedModule, x: ARTBOARD_MARGIN, y: ARTBOARD_MARGIN }
    : placedModule)
}

/** Big enough to hold every module plus the margin. The viewport is the floor, and the
 * stylesheet sets it — `min-width` and `min-height` beat these two whenever they are
 * the smaller of the pair. */
export function artboardSize (
  placedModules: PlacedModule[],
  moduleHeights: Record<string, number>
): { width: number, height: number } {
  const rightEdges = placedModules.map(placedModule => placedModule.x + MODULE_WIDTH)
  const bottomEdges = placedModules.map(placedModule => placedModule.y + (moduleHeights[placedModule.id] ?? 0))
  return {
    width: Math.max(0, ...rightEdges) + ARTBOARD_MARGIN,
    height: Math.max(0, ...bottomEdges) + ARTBOARD_MARGIN
  }
}
