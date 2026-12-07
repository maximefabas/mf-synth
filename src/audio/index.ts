import { useEffect, useState } from 'preact/hooks'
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

function sourceNodeInto (moduleId: string, portId: string): ToneAudioNode | undefined {
  let source: ToneAudioNode | undefined
  appliedConnections.forEach(connection => {
    if (connection.destination.moduleId !== moduleId) return
    if (connection.destination.portId !== portId) return
    source = modulePorts.get(connection.source.moduleId)?.outputs[connection.source.portId]
  })
  return source
}

const DRIVEN_VALUE_SAMPLE_COUNT = 64

/** Below this a reading has not moved enough to be worth a render. It is what keeps a
 * driven field from re-rendering sixty times a second while nothing is happening — a
 * control signal holding still costs nothing, and only a moving one costs frames. */
const DRIVEN_VALUE_EPSILON = 0.0001

function meanOf (samples: Float32Array): number {
  if (samples.length === 0) return 0
  let total = 0
  samples.forEach(sample => { total += sample })
  return total / samples.length
}

/** What is actually arriving at a driven in port. A driven `AudioParam` cannot be read
 * back, so the cable's own source is tapped instead — which is exact, because an in port
 * holds one cable at a time and there is nothing else to sum.
 *
 * The source is re-resolved each frame rather than listed as a dependency: a cable
 * replaced in the hole changes what arrives without changing that something does. */
export function useDrivenPortValue (
  moduleId: string,
  portId: string,
  isDriven: boolean
): number | null {
  const [value, setValue] = useState<number | null>(null)

  useEffect(() => {
    if (!isDriven) {
      setValue(null)
      return
    }
    const analyser = new Tone.Analyser({ type: 'waveform', size: DRIVEN_VALUE_SAMPLE_COUNT })
    let attachedSource: ToneAudioNode | undefined

    let frameRequest = requestAnimationFrame(function read (): void {
      const source = sourceNodeInto(moduleId, portId)
      if (source !== attachedSource) {
        if (attachedSource !== undefined) attachedSource.disconnect(analyser)
        if (source !== undefined) source.connect(analyser)
        attachedSource = source
      }
      if (attachedSource !== undefined) {
        const sampled = meanOf(analyser.getValue() as Float32Array)
        setValue(previous => previous !== null && Math.abs(previous - sampled) < DRIVEN_VALUE_EPSILON
          ? previous
          : sampled)
      }
      frameRequest = requestAnimationFrame(read)
    })

    return () => {
      cancelAnimationFrame(frameRequest)
      if (attachedSource !== undefined) attachedSource.disconnect(analyser)
      analyser.dispose()
      setValue(null)
    }
  }, [moduleId, portId, isDriven])

  return value
}
