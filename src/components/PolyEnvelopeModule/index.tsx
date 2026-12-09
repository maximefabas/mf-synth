import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  createGateJack,
  gateCrossingTime,
  type GateJack,
  registerModuleAudio,
  unregisterModuleAudio
} from '../../audio/index.js'
import {
  createEnvelopeParameterJacks,
  createFullScaleEnvelope,
  type EnvelopeSettings,
  useEnvelopeParameters
} from '../EnvelopeParameters/index.js'
import {
  type ModuleFrameProps,
  type ModuleInPort,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

function voiceGatePortId (voiceIndex: number): string {
  return `gate-${voiceIndex}`
}

function voiceOutputPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}`
}

/** One set of stages, several envelopes. Every voice opens and closes on its own gate and
 * puts out its own full-scale curve, but they all share one attack, decay, sustain and
 * release — the same `EnvelopeParameters` an `Envelope` carries, each jack reaching every
 * voice at once. It is the second half of a polyphonic chain, after a keyboard's gates and
 * before a `Poly VCA`'s gains.
 *
 * A gate in grows the way a `Poly VCO`'s frequency ins do: one free past the last in use.
 * A gate here takes a voltage only — the note stream an `Envelope` also takes is one
 * stream for a whole keyboard, which is the opposite of a voice. */
export function PolyEnvelopeModule (frameProps: ModuleFrameProps): JSX.Element {
  const [voiceCount, setVoiceCount] = useState(1)
  const [openVoices, setOpenVoices] = useState<boolean[]>([])
  const envelopesRef = useRef<Tone.Envelope[]>([])
  const { moduleId } = frameProps

  const drivenGates = Array.from(
    { length: voiceCount },
    (unusedValue, voiceIndex) => frameProps.isPortDriven(voiceGatePortId(voiceIndex))
  )
  const requiredVoiceCount = drivenGates.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredVoiceCount !== voiceCount) setVoiceCount(requiredVoiceCount)
  }, [requiredVoiceCount, voiceCount])

  useEffect(() => {
    const fullScaleEnvelopes = Array.from({ length: voiceCount }, () => createFullScaleEnvelope())
    const gateJacks: GateJack[] = fullScaleEnvelopes.map(({ envelope }, voiceIndex) =>
      createGateJack(crossing => {
        setOpenVoices(current => {
          const next = [...current]
          next[voiceIndex] = crossing.isOpen
          return next
        })
        const atTime = gateCrossingTime(crossing)
        if (crossing.isOpen) envelope.triggerAttack(atTime)
        else envelope.triggerRelease(atTime)
      }))
    const parameterJacks = createEnvelopeParameterJacks()
    envelopesRef.current = fullScaleEnvelopes.map(({ envelope }) => envelope)
    const outputs: Record<string, Tone.ToneAudioNode> = {}
    const inputs: Record<string, Tone.ToneAudioNode> = { ...parameterJacks.inputs }
    fullScaleEnvelopes.forEach(({ output }, voiceIndex) => {
      outputs[voiceOutputPortId(voiceIndex)] = output
    })
    gateJacks.forEach((gateJack, voiceIndex) => {
      inputs[voiceGatePortId(voiceIndex)] = gateJack.input
    })
    registerModuleAudio(moduleId, { outputs, inputs })
    return () => {
      unregisterModuleAudio(moduleId)
      gateJacks.forEach(gateJack => gateJack.dispose())
      parameterJacks.dispose()
      fullScaleEnvelopes.forEach(({ envelope, output }) => {
        output.dispose()
        envelope.dispose()
      })
      envelopesRef.current = []
      setOpenVoices([])
    }
  }, [moduleId, voiceCount])

  const { settings, rows } = useEnvelopeParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    envelopesRef,
    envelopeCount: voiceCount
  })

  useModuleSettingsReader<EnvelopeSettings>(moduleId, settings)

  const outBands: ModuleOutBand[] = drivenGates.map((unusedValue, voiceIndex) => ({
    ports: [{
      id: voiceOutputPortId(voiceIndex),
      name: `voice ${voiceIndex + 1}`,
      signalKind: 'signal'
    }]
  }))

  const inPorts: ModuleInPort[] = drivenGates.map((unusedValue, voiceIndex) => ({
    id: voiceGatePortId(voiceIndex),
    name: `gate ${voiceIndex + 1}`,
    accepts: ['signal'],
    reading: openVoices[voiceIndex] === true ? 'open' : 'closed'
  }))

  return <SynthModule
    {...frameProps}
    title='Poly Envelope'
    outBands={outBands}
    inPorts={inPorts}>
    {rows}
  </SynthModule>
}
