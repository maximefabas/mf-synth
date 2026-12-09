import { MAIN_INPUT_PORT_ID } from '../audio/strip.js'
import { randomCableColor } from '../cable-color/index.js'
import { GATE_PORT_ID as ENVELOPE_GATE_PORT_ID } from '../components/EnvelopeModule/index.js'
import { voiceGatePortId, voicePitchPortId } from '../components/KeyboardModule/parameters.js'
import {
  MODULE_WIDTH,
  type PortDirection
} from '../components/SynthModule/index.js'
import { INPUT_PORT_ID as VCA_INPUT_PORT_ID } from '../components/VcaModule/index.js'
import { GAIN_PORT_ID as VCA_GAIN_PORT_ID } from '../components/VcaParameters/index.js'
import { FREQUENCY_PORT_ID as VCO_FREQUENCY_PORT_ID } from '../components/VcoModule/index.js'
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

/** The columns the board opens in, and the empty band between two of them. */
export const INITIAL_COLUMN_COUNT = 3
export const INITIAL_COLUMN_GAP = ARTBOARD_MARGIN

/** **The board opens as a monophonic synthesizer**, which is the smallest patch that
 * plays a note and the one every other starts from: a keyboard of one voice tunes an
 * oscillator and opens an envelope, the envelope opens the amplifier the oscillator runs
 * through, and the amplifier reaches the master. Every other kind is added by hand. The
 * master comes first, since it holds the artboard's corner; the rest follow the order the
 * signal travels. */
export const INITIAL_MODULE_KINDS: SynthModuleKind[] = ['master', 'keyboard', 'vco', 'envelope', 'vca']

export function initialModuleId (kind: SynthModuleKind): string {
  return kind === 'master' ? MASTER_MODULE_ID : `initial-${kind}`
}

export const INITIAL_MODULES: PlacedModule[] = INITIAL_MODULE_KINDS.map((kind, index) => ({
  id: initialModuleId(kind),
  kind,
  x: ARTBOARD_MARGIN + ((index % INITIAL_COLUMN_COUNT) * (MODULE_WIDTH + INITIAL_COLUMN_GAP)),
  y: ARTBOARD_MARGIN
}))

/** The chain, as five cables. The first voice is the only one a keyboard opens with, so
 * `pitch` and `gate` both come off it — a second voice is a second chain, which is
 * roadmap row 4's business and not the opening board's. */
export const INITIAL_CONNECTIONS: Connection[] = [
  {
    source: { moduleId: initialModuleId('keyboard'), portId: voicePitchPortId(0) },
    destination: { moduleId: initialModuleId('vco'), portId: VCO_FREQUENCY_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('keyboard'), portId: voiceGatePortId(0) },
    destination: { moduleId: initialModuleId('envelope'), portId: ENVELOPE_GATE_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('vco'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('vca'), portId: VCA_INPUT_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('envelope'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('vca'), portId: VCA_GAIN_PORT_ID }
  },
  {
    source: { moduleId: initialModuleId('vca'), portId: OUTPUT_PORT_ID },
    destination: { moduleId: initialModuleId('master'), portId: MAIN_INPUT_PORT_ID }
  }
].map(ends => ({ id: crypto.randomUUID(), ...ends, color: randomCableColor() }))

/** The same modules, each one dropped into whichever column is currently the shortest —
 * which is what keeps three columns of wildly unequal blocks about as tall as each other.
 * A height is measured rather than declared, so this can only run once the browser has
 * answered, and it runs exactly once: a module's place is the user's from then on. */
export function columnStackedModules (
  placedModules: PlacedModule[],
  moduleHeights: Record<string, number>
): PlacedModule[] {
  const columnBottoms = new Array<number>(INITIAL_COLUMN_COUNT).fill(ARTBOARD_MARGIN)
  return placedModules.map(placedModule => {
    const shortestColumn = columnBottoms.indexOf(Math.min(...columnBottoms))
    const y = columnBottoms[shortestColumn] ?? ARTBOARD_MARGIN
    columnBottoms[shortestColumn] = y + (moduleHeights[placedModule.id] ?? 0) + ARTBOARD_MARGIN
    return {
      ...placedModule,
      x: ARTBOARD_MARGIN + (shortestColumn * (MODULE_WIDTH + INITIAL_COLUMN_GAP)),
      y
    }
  })
}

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
