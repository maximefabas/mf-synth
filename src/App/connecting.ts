import { type PortDirection } from '../components/SynthModule/index.js'
import {
  EMPTY_MODULE_PORT_LAYOUT,
  inPortDescriptionsOf,
  type ModulePortLayout,
  type OutPortDescription,
  type SynthModuleKind
} from '../synth/index.js'
import { type Connection, type PlacedModule, type PortReference } from './board.js'


export function outPortIdsOf (layout: ModulePortLayout): string[] {
  return layout.outBands.flatMap(outBand => outBand.ports.map(outPort => outPort.id))
}

export function outPortDescriptionOf (layout: ModulePortLayout, portId: string): OutPortDescription | undefined {
  return layout.outBands
    .flatMap(outBand => outBand.ports)
    .find(outPort => outPort.id === portId)
}

/** The kinds that hold a signal back long enough for Web Audio to run a cycle through
 * them — a render quantum, 128 samples, is the engine's own threshold. **None exists
 * yet**, so the clause below refuses every audio loop until a delay module lands here. */
export const DELAYING_SYNTH_MODULE_KINDS: SynthModuleKind[] = []

/** The modules an audio cable reaches from this one directly. Only audio counts: an
 * event is not a stream at all, so it cannot starve the engine the way an undelayed
 * audio loop does. */
export function audioDestinationsOf (
  moduleId: string,
  connections: Connection[],
  portLayouts: Record<string, ModulePortLayout>
): string[] {
  return connections
    .filter(connection => connection.source.moduleId === moduleId)
    .filter(connection => {
      const layout = portLayouts[connection.source.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
      return outPortDescriptionOf(layout, connection.source.portId)?.signalKind === 'signal'
    })
    .map(connection => connection.destination.moduleId)
}

/** The audio path from one module to another, module by module, or null when there is
 * none. The path itself is what the caller needs: whether a loop is allowed depends on
 * what sits along it. */
export function audioPathBetween (
  fromModuleId: string,
  toModuleId: string,
  connections: Connection[],
  portLayouts: Record<string, ModulePortLayout>
): string[] | null {
  const visited = new Set<string>()
  function walk (moduleId: string, travelled: string[]): string[] | null {
    if (moduleId === toModuleId) return [...travelled, moduleId]
    if (visited.has(moduleId)) return null
    visited.add(moduleId)
    for (const nextModuleId of audioDestinationsOf(moduleId, connections, portLayouts)) {
      const found = walk(nextModuleId, [...travelled, moduleId])
      if (found !== null) return found
    }
    return null
  }
  return walk(fromModuleId, [])
}

/** Three refusals: a module cannot feed itself, an in port cannot accept what the out
 * carries, and an audio cable cannot close a loop. **An in port still holds one cable at
 * a time** — no jack anywhere takes two plugs, and summing is what a `Merger` is for —
 * but a second cable arriving replaces the first rather than being refused, which is
 * what unplugging and replugging would do and saves the cutting. An out feeds as many
 * destinations as it likes, which is the one place a patchboard is still looser than a
 * rack.
 *
 * **The loop is refused because Web Audio mutes it**, silently and whole, unless
 * something on it delays by a render quantum. A patch that stops making a sound with no
 * cable looking wrong is worse than a cable that will not land. */
export function canConnect (
  sourcePort: PortReference,
  destinationPort: PortReference,
  portLayouts: Record<string, ModulePortLayout>,
  connections: Connection[],
  placedModules: PlacedModule[]
): boolean {
  if (sourcePort.moduleId === destinationPort.moduleId) return false
  const sourceLayout = portLayouts[sourcePort.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
  const destinationLayout = portLayouts[destinationPort.moduleId] ?? EMPTY_MODULE_PORT_LAYOUT
  const outPort = outPortDescriptionOf(sourceLayout, sourcePort.portId)
  const inPort = inPortDescriptionsOf(destinationLayout)
    .find(candidate => candidate.id === destinationPort.portId)
  if (outPort === undefined || inPort === undefined) return false
  if (!inPort.accepts.includes(outPort.signalKind)) return false
  if (outPort.signalKind !== 'signal') return true
  const loopingPath = audioPathBetween(
    destinationPort.moduleId,
    sourcePort.moduleId,
    connections,
    portLayouts
  )
  if (loopingPath === null) return true
  return loopingPath.some(moduleId => {
    const kind = placedModules.find(placedModule => placedModule.id === moduleId)?.kind
    return kind !== undefined && DELAYING_SYNTH_MODULE_KINDS.includes(kind)
  })
}

export function cableInto (
  connections: Connection[],
  destinationPort: PortReference
): Connection | undefined {
  return connections.find(connection => connection.destination.moduleId === destinationPort.moduleId
    && connection.destination.portId === destinationPort.portId)
}

/** Which end of a cable is which, settled on landing: whichever end was clicked second
 * decides, since a pull carries no direction until both ends are in. */
export function connectionEndsOf (
  portReference: PortReference,
  direction: PortDirection,
  origin: PortReference
): { source: PortReference, destination: PortReference } {
  return direction === 'in'
    ? { source: origin, destination: portReference }
    : { source: portReference, destination: origin }
}
