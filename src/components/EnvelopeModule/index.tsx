import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  createGateJack,
  gateCrossingTime,
  registerModuleAudio,
  unregisterModuleAudio
} from '../../audio/index.js'
import {
  type PortEvent,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  createEnvelopeParameterJacks,
  createFullScaleEnvelope,
  type EnvelopeSettings,
  useEnvelopeParameters
} from '../EnvelopeParameters/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useModuleSettingsReader } from '../../patch/index.js'

export const GATE_PORT_ID = 'gate'

/** The block that ends a note. A gate says when, this says how, and what comes out is
 * **full scale** — so it drives a `VCA`'s gain, a filter's cutoff or a pitch, and the
 * patch says which rather than the block deciding. `Tone.Envelope` runs 0 to 1 where a
 * cable carries -1 to +1, so a `GainToAudio` sits between them: closed is the bottom of
 * whatever it drives and the peak is the top.
 *
 * **Its gate in is an ordinary signal in**, and the crossings of zero are what it acts
 * on. Tone's envelope opens on a method call rather than on a voltage, so something has
 * to watch the wire: `audio/`'s `createGateJack` puts that watch in the audio thread,
 * where the crossing is found sample by sample and arrives with its own timestamp —
 * reading the level once a frame would have put sixteen milliseconds of slack on every
 * attack, and a different amount each time.
 *
 * It still takes a note stream in the same hole, which opens it while anything at all is
 * held — the one kind of cable that is not a voltage, so the jack is drawn as the signal
 * it mostly carries.
 *
 * **`Tone.Envelope` and not `Tone.AmplitudeEnvelope`**: the second is an envelope fused
 * with its own gain stage, sitting in the audio path, which no rack has and which would
 * make the `VCA` beside it redundant. Nothing audio passes through here.
 *
 * **A cable takes the place of the control it lands on**, so a `VCA` an envelope is to
 * open needs nothing done to its gain knob: the knob stops speaking for as long as the
 * cable is in.
 *
 * **Its four stages are `EnvelopeParameters`**, the same rows a `Poly Envelope` carries,
 * so the two cannot drift apart. */
export function EnvelopeModule (frameProps: ModuleFrameProps): JSX.Element {
  const [isOpen, setIsOpen] = useState(false)
  const envelopesRef = useRef<Tone.Envelope[]>([])
  const heldNoteNumbersRef = useRef<number[]>([])

  // A note stream opens on the first note held and closes on the last released, so a
  // second note arriving under the first does not restart the attack.
  const listenerRef = useRef((portEvent: PortEvent) => {
    const envelope = envelopesRef.current[0]
    if (envelope === undefined) return
    const heldBefore = heldNoteNumbersRef.current.length
    heldNoteNumbersRef.current = portEvent.note.type === 'note-on'
      ? [...heldNoteNumbersRef.current, portEvent.note.noteNumber]
      : heldNoteNumbersRef.current.filter(noteNumber => noteNumber !== portEvent.note.noteNumber)
    const heldAfter = heldNoteNumbersRef.current.length
    setIsOpen(heldAfter > 0)
    if (heldBefore === 0 && heldAfter > 0) envelope.triggerAttack()
    if (heldBefore > 0 && heldAfter === 0) envelope.triggerRelease()
  })

  const { moduleId } = frameProps

  useEffect(() => {
    const { envelope, output } = createFullScaleEnvelope()
    const parameterJacks = createEnvelopeParameterJacks()
    // The crossing carries the moment the voltage crossed, so what is scheduled is that
    // moment and not this one — which is what keeps an attack off the frame it was
    // noticed in.
    const gateJack = createGateJack(crossing => {
      setIsOpen(crossing.isOpen)
      const atTime = gateCrossingTime(crossing)
      if (crossing.isOpen) envelope.triggerAttack(atTime)
      else envelope.triggerRelease(atTime)
    })
    envelopesRef.current = [envelope]
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: output },
      inputs: { ...parameterJacks.inputs, [GATE_PORT_ID]: gateJack.input }
    })
    registerModuleEvents(moduleId, { emitters: {}, listeners: { [GATE_PORT_ID]: listenerRef.current } })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleEvents(moduleId)
      parameterJacks.dispose()
      gateJack.dispose()
      output.dispose()
      envelope.dispose()
      envelopesRef.current = []
      heldNoteNumbersRef.current = []
    }
  }, [moduleId])

  const { settings, rows } = useEnvelopeParameters({
    moduleId,
    isPortDriven: frameProps.isPortDriven,
    envelopesRef,
    envelopeCount: 1
  })

  useModuleSettingsReader<EnvelopeSettings>(moduleId, settings)

  return <SynthModule
    {...frameProps}
    title='Envelope'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{
      id: GATE_PORT_ID,
      name: 'gate',
      accepts: ['signal', 'note-stream'],
      reading: isOpen ? 'open' : 'closed'
    }]}>
    {rows}
  </SynthModule>
}
