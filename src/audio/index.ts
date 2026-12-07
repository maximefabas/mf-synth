import * as Tone from 'tone'
// Tone re-exports its classes from the package root but not the node types its own
// `connect()` is typed with, so these two come from the path they are declared at.
import type { InputNode, ToneAudioNode } from 'tone/build/esm/core/context/ToneAudioNode.js'

/** What a module hands the graph: one Tone object per port it declared, under the same
 * id. An out is anything that can be connected from, an in anything that can be
 * connected to — a node, a `Param` or a `Signal`. A port carrying an event rather than a
 * signal has nothing here, since no `connect()` call reaches a method. */
export type ModuleAudioPorts = {
  outputs: Record<string, ToneAudioNode>
  inputs: Record<string, InputNode>
}

export type AudioPortAddress = {
  moduleId: string
  portId: string
}

export type AudioConnection = {
  source: AudioPortAddress
  destination: AudioPortAddress
}

const modulePorts = new Map<string, ModuleAudioPorts>()
const appliedConnections = new Map<string, AudioConnection>()

export function registerModuleAudio (moduleId: string, ports: ModuleAudioPorts): void {
  modulePorts.set(moduleId, ports)
}

export function unregisterModuleAudio (moduleId: string): void {
  modulePorts.delete(moduleId)
}

function endsOf (connection: AudioConnection): { source: ToneAudioNode, destination: InputNode } | null {
  const source = modulePorts.get(connection.source.moduleId)?.outputs[connection.source.portId]
  const destination = modulePorts.get(connection.destination.moduleId)?.inputs[connection.destination.portId]
  if (source === undefined || destination === undefined) return null
  return { source, destination }
}

/** The patch as the artboard holds it, made real. Cables are applied by difference
 * rather than torn down and rebuilt, so a cable that has not changed is never
 * interrupted — reconnecting one mid-signal is audible.
 *
 * An end that answers nothing is a module already disposed, and disposing a Tone node
 * severs what it was connected to, so there is nothing left to undo. */
export function applyAudioConnections (connections: Record<string, AudioConnection>): void {
  appliedConnections.forEach((applied, connectionId) => {
    if (connections[connectionId] !== undefined) return
    const ends = endsOf(applied)
    if (ends !== null) ends.source.disconnect(ends.destination)
    appliedConnections.delete(connectionId)
  })
  Object.entries(connections).forEach(([connectionId, connection]) => {
    if (appliedConnections.has(connectionId)) return
    const ends = endsOf(connection)
    if (ends === null) return
    ends.source.connect(ends.destination)
    appliedConnections.set(connectionId, connection)
  })
}

export function audioContextState (): AudioContextState {
  return Tone.getContext().state
}

/** A browser will not let a page make a sound until someone has touched it, so this is
 * called from the first press on the artboard rather than on load. */
export async function startAudio (): Promise<void> {
  if (audioContextState() === 'running') return
  await Tone.start()
}
