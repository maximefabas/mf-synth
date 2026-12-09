import { useEffect, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  choiceIndexAtFullScale,
  type ControlScale,
  controlCurveOf,
  controlScaleCurve,
  steppedValueAtFullScale,
  valueAtFullScale
} from '../control-scale/index.js'
import {
  GATE_CLOSED_VALUE,
  GATE_DETECTOR_PROCESSOR_NAME,
  GATE_OPEN_VALUE,
  GATE_RETRIGGER_DIP_SECONDS,
  type GateCrossing,
  isGateOpenAtFullScale
} from '../gate/index.js'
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

type AppliedConnection = {
  connection: AudioConnection
  source: ToneAudioNode
  destination: InputNode
}

const modulePorts = new Map<string, ModuleAudioPorts>()
const appliedConnections = new Map<string, AppliedConnection>()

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

/** **The only way a source is detached here.** A disposed node has already severed what
 * it reached, and asking it to disconnect again throws — inside an effect cleanup, that
 * throw stalls Preact's effect queue for good, so every effect on the page stops running.
 * Deleting a module whose cable fed a tapped jack did exactly that. */
function disconnectUnlessDisposed (source: ToneAudioNode, destination: InputNode): void {
  if (!source.disposed) source.disconnect(destination)
}

function unapply (connectionId: string, applied: AppliedConnection): void {
  disconnectUnlessDisposed(applied.source, applied.destination)
  appliedConnections.delete(connectionId)
}

/** The patch as the artboard holds it, made real. Cables are applied by difference
 * rather than torn down and rebuilt, so a cable that has not changed is never
 * interrupted — reconnecting one mid-signal is audible.
 *
 * **What is compared is the nodes, not the cable.** A module rebuilds its nodes when its
 * own shape moves — a poly oscillator given another voice, a keyboard given another —
 * and a cable nobody touched then points at something disposed. Holding the resolved
 * ends and checking them is what catches that; holding only the cable's identity is what
 * made a patched poly oscillator go silent. */
export function applyAudioConnections (connections: Record<string, AudioConnection>): void {
  appliedConnections.forEach((applied, connectionId) => {
    if (connections[connectionId] === undefined) unapply(connectionId, applied)
  })
  Object.entries(connections).forEach(([connectionId, connection]) => {
    const ends = endsOf(connection)
    const applied = appliedConnections.get(connectionId)
    if (applied !== undefined) {
      if (ends !== null && applied.source === ends.source && applied.destination === ends.destination) return
      unapply(connectionId, applied)
    }
    if (ends === null) return
    ends.source.connect(ends.destination)
    appliedConnections.set(connectionId, { connection, ...ends })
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

/** Everything the page plays, cut at the speakers. **This is the page's switch and not a
 * parameter of the patch**: a `Master`'s own `mute` is a control a cable can reach and a
 * file remembers, where this one sits outside the graph, nothing can drive it and nothing
 * saves it. */
export function setAudioOutputMuted (isMuted: boolean): void {
  Tone.getDestination().mute = isMuted
}

function sourceNodeInto (moduleId: string, portId: string): ToneAudioNode | undefined {
  let source: ToneAudioNode | undefined
  appliedConnections.forEach(applied => {
    if (applied.connection.destination.moduleId !== moduleId) return
    if (applied.connection.destination.portId !== portId) return
    source = applied.source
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
        if (attachedSource !== undefined) disconnectUnlessDisposed(attachedSource, analyser)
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
      if (attachedSource !== undefined) disconnectUnlessDisposed(attachedSource, analyser)
      analyser.dispose()
      setValue(null)
    }
  }, [moduleId, portId, isDriven])

  return value
}

/** The stage between a cable and a parameter, and the reason a jack can promise anything
 * at all. **A cable carries -1 to +1 and never anything else**; what that means for the
 * parameter behind it is this curve's business. The shaper clamps its own input, so a
 * cable cannot leave the scale however hard it is driven.
 *
 * **The gate is what makes a jack and its control exclusive.** Web Audio adds a connected
 * signal to a parameter's own value, so a jack that merely connected would sum with the
 * slider beside it — two hands on one quantity. Open while a cable is there and shut
 * otherwise, with the parameter's own value zeroed in the first case, there is only ever
 * one of them speaking. */
export type ControlJack = {
  /** What a cable lands on, and what the module registers as its in port. */
  input: Tone.ToneAudioNode
  /** Connected to the parameter by the module, and opened only while a cable is in. */
  gate: Tone.Gain
  dispose: () => void
}

export function createCurveControlJack (curve: Float32Array): ControlJack {
  const converter = new Tone.WaveShaper({ mapping: curve })
  const gate = new Tone.Gain(0)
  converter.connect(gate)
  return {
    input: converter,
    gate,
    dispose: () => {
      converter.dispose()
      gate.dispose()
    }
  }
}

export function createControlJack (scale: ControlScale): ControlJack {
  return createCurveControlJack(controlScaleCurve(scale))
}

/** **A jack for a `Param` that refuses zero** — a compressor's ratio starts at 1, its
 * threshold is bounded in decibels — so the parameter cannot be emptied to make room for
 * the cable. It is held at `floor` instead while a cable is in, and the curve carries
 * only what lies above it: the two add up to the scale's own figure. */
export function createFloorControlJack (scale: ControlScale, floor: number): ControlJack {
  return createCurveControlJack(controlCurveOf(fullScaleValue => valueAtFullScale(scale, fullScaleValue) - floor))
}

/** **The other half of a jack, for a parameter no `Param` stands behind** — an envelope's
 * four stages, an oscillator's phase, a keyboard's reference pitch. There is nothing for
 * a signal to be summed into, so the cable lands on a node that goes nowhere and
 * `useDrivenControlValue` taps its source instead: the voltage is read once a frame and
 * written through the setter.
 *
 * That makes it a control rate rather than an audio one, which is all these parameters
 * ever needed — nobody modulates an attack time at audio rate. **The scale is the same
 * one the slider reads**, so a sampled jack and a shaper jack promise exactly the same
 * amplitude; only where the conversion happens differs. */
export type SampledControlJack = {
  input: Tone.ToneAudioNode
  dispose: () => void
}

export function createSampledControlJack (): SampledControlJack {
  const terminator = new Tone.Gain(1)
  return {
    input: terminator,
    dispose: () => terminator.dispose()
  }
}

/** **The third kind of jack, and the only one that reports an instant.** A gate is an
 * ordinary signal, so a cable lands on a node here exactly as it does on a sampled jack
 * — but what the receiver wants is the *crossing*, and a level read once a frame can only
 * say which frame it crossed in. Sixteen milliseconds of slack, different every time, is
 * heard as a loose attack.
 *
 * So the detection goes into the audio thread: `gate-detector/` examines the voltage
 * sample by sample and posts each crossing out with its own timestamp. A jack is usable
 * before the worklet has loaded and reports nothing until it has. */
export type GateJack = {
  input: Tone.ToneAudioNode
  dispose: () => void
}

/** Where `scripts/build-src` puts the detector's own bundle. */
const GATE_DETECTOR_MODULE_URL = '/gate-detector.js'

/** One fetch per page however many gate jacks ask for it, since registering a processor
 * name twice on one context throws. */
let gateDetectorModule: Promise<void> | null = null

function loadGateDetector (): Promise<void> {
  gateDetectorModule ??= Tone.getContext().addAudioWorkletModule(GATE_DETECTOR_MODULE_URL)
  return gateDetectorModule
}

export function createGateJack (onCrossing: (crossing: GateCrossing) => void): GateJack {
  const terminator = new Tone.Gain(1)
  let detector: AudioWorkletNode | null = null
  let isDisposed = false
  // [WIP] Declaring no output is what makes the detector a sink, so the graph pulls it
  // although nothing comes out the other side. If a gate ever reads nothing in a browser,
  // the fallback is one output into a `Gain(0)` on the destination.
  void loadGateDetector().then(() => {
    if (isDisposed) return
    detector = Tone.getContext().createAudioWorkletNode(GATE_DETECTOR_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 0
    })
    detector.port.onmessage = message => onCrossing(message.data as GateCrossing)
    terminator.connect(detector)
  })
  return {
    input: terminator,
    dispose: () => {
      isDisposed = true
      if (detector !== null) detector.port.onmessage = null
      terminator.dispose()
    }
  }
}

/** When a crossing takes effect, which is **the crossing's own moment plus the lookahead
 * Tone schedules everything by** rather than « now ». The detection runs a couple of
 * milliseconds behind the voltage and the lookahead is a hundred, so the instant asked
 * for is still ahead of the clock: the offset is a constant — the very one
 * `triggerAttack()` with no argument already carries — and the jitter is gone. The clamp
 * is the floor under a message that arrived later than the lookahead. */
export function gateCrossingTime (crossing: GateCrossing): number {
  const context = Tone.getContext()
  return Math.max(crossing.atSeconds + context.lookAhead, context.currentTime)
}

/** A gate out, written as the voltage it is. **Scheduled rather than assigned, and the
 * schedule cleared first**: a release arriving inside a retrigger dip would otherwise be
 * overtaken by the reopening that dip had already booked. */
export function writeGate (gate: Tone.Signal<'number'>, isOpen: boolean, atTime: number): void {
  gate.cancelScheduledValues(atTime)
  gate.setValueAtTime(isOpen ? GATE_OPEN_VALUE : GATE_CLOSED_VALUE, atTime)
}

/** A voice handed a new note without being released. **On a wire an edge has to have a
 * duration**, so closing and reopening in one breath says nothing at all — it dips, for
 * longer than the detector's hold, and comes back. */
export function writeGateRetrigger (gate: Tone.Signal<'number'>, atTime: number): void {
  gate.cancelScheduledValues(atTime)
  gate.setValueAtTime(GATE_CLOSED_VALUE, atTime)
  gate.setValueAtTime(GATE_OPEN_VALUE, atTime + GATE_RETRIGGER_DIP_SECONDS)
}

/** What a cable is setting a control to, **in the control's own terms** — hertz, cents,
 * seconds — against the scale the slider beside it reads. `useDrivenPortValue` is the
 * same reading left in full scale, for whoever wants it unconverted. */
export function useDrivenControlValue (
  moduleId: string,
  portId: string,
  scale: ControlScale,
  isDriven: boolean
): number | null {
  const fullScaleValue = useDrivenPortValue(moduleId, portId, isDriven)
  return fullScaleValue === null ? null : valueAtFullScale(scale, fullScaleValue)
}

/** What a cable is setting a switch to — a mute, a retrigger — read by the gate law:
 * zero and above is on, below zero is off. `null` while the hole is empty. */
export function useDrivenSwitch (
  moduleId: string,
  portId: string,
  isDriven: boolean
): boolean | null {
  const fullScaleValue = useDrivenPortValue(moduleId, portId, isDriven)
  return fullScaleValue === null ? null : isGateOpenAtFullScale(fullScaleValue)
}

/** What a cable is setting a whole-numbered control to — a partial count, a voice count,
 * an octave — landed on the scale's own step. **This is the quantizer behind a discrete
 * jack**, and it is here rather than in the patch: a cable into a count has nowhere else
 * to round, and an unrounded one sent `sine1.6` to Tone once already. */
export function useDrivenSteppedControlValue (
  moduleId: string,
  portId: string,
  scale: ControlScale,
  isDriven: boolean
): number | null {
  const fullScaleValue = useDrivenPortValue(moduleId, portId, isDriven)
  return fullScaleValue === null ? null : steppedValueAtFullScale(scale, fullScaleValue)
}

/** Which option a cable is picking out of a list, by the equal-band law — the other half
 * of the quantizer behind a discrete jack. The count divides full scale, so a list of
 * five waveforms is five equal bands however they are ordered. */
export function useDrivenChoiceIndex (
  moduleId: string,
  portId: string,
  choiceCount: number,
  isDriven: boolean
): number | null {
  const fullScaleValue = useDrivenPortValue(moduleId, portId, isDriven)
  return fullScaleValue === null ? null : choiceIndexAtFullScale(choiceCount, fullScaleValue)
}

/** The option itself, for the lists that are held as their own value rather than as an
 * index into one. */
export function useDrivenChoice<Choice extends string> (
  moduleId: string,
  portId: string,
  choices: readonly Choice[],
  isDriven: boolean
): Choice | null {
  const index = useDrivenChoiceIndex(moduleId, portId, choices.length, isDriven)
  return index === null ? null : (choices[index] ?? null)
}
