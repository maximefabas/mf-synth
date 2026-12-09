import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  createGateJack,
  createSampledControlJack,
  gateCrossingTime,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenControlValue
} from '../../audio/index.js'
import {
  type PortEvent,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('envelope-module')

const GATE_PORT_ID = 'gate'

const ATTACK_PORT_ID = 'attack'
const DECAY_PORT_ID = 'decay'
const SUSTAIN_PORT_ID = 'sustain'
const RELEASE_PORT_ID = 'release'

const MIN_STAGE_SECONDS = 0.001
const MAX_STAGE_SECONDS = 10

const DEFAULT_ATTACK_SECONDS = 0.01
const DEFAULT_DECAY_SECONDS = 0.1
const DEFAULT_SUSTAIN = 0.5
const DEFAULT_RELEASE_SECONDS = 1

/** Exponential: a millisecond matters at the short end and a tenth of a second does not
 * at the long one. */
const STAGE_SCALE: ControlScale = {
  min: MIN_STAGE_SECONDS,
  max: MAX_STAGE_SECONDS,
  curve: 'exponential',
  step: 0.001,
  unit: 's'
}

const SUSTAIN_SCALE: ControlScale = {
  min: 0,
  max: 1,
  curve: 'linear',
  step: 0.01
}

type Settings = {
  attackSeconds: number
  decaySeconds: number
  sustain: number
  releaseSeconds: number
}

/** The block that ends a note. A gate says when, this says how, and what comes out is a
 * control voltage between 0 and full scale — so it drives a `VCA`'s gain, a filter's
 * cutoff or a pitch, and the patch says which rather than the block deciding.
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
 * **Its four stages are plain Tone properties rather than `Param`s**, so each jack is a
 * sampled one: the voltage is read once a frame and written through the setter, there
 * being nothing for a `connect()` call to reach. Nobody modulates an attack time at
 * audio rate, so control rate is all these ever needed. */
export function EnvelopeModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [attackSeconds, setAttackSeconds] = useState(loaded?.attackSeconds ?? DEFAULT_ATTACK_SECONDS)
  const [decaySeconds, setDecaySeconds] = useState(loaded?.decaySeconds ?? DEFAULT_DECAY_SECONDS)
  const [sustain, setSustain] = useState(loaded?.sustain ?? DEFAULT_SUSTAIN)
  const [releaseSeconds, setReleaseSeconds] = useState(loaded?.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
  const [attackDisplay, setAttackDisplay] = useState<ParameterDisplay>('range')
  const [decayDisplay, setDecayDisplay] = useState<ParameterDisplay>('range')
  const [sustainDisplay, setSustainDisplay] = useState<ParameterDisplay>('range')
  const [releaseDisplay, setReleaseDisplay] = useState<ParameterDisplay>('range')
  const [isOpen, setIsOpen] = useState(false)
  const envelopeRef = useRef<Tone.Envelope | null>(null)
  const heldNoteNumbersRef = useRef<number[]>([])

  // A note stream opens on the first note held and closes on the last released, so a
  // second note arriving under the first does not restart the attack.
  const listenerRef = useRef((portEvent: PortEvent) => {
    const envelope = envelopeRef.current
    if (envelope === null) return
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
  const drivenAttack = useDrivenControlValue(
    moduleId,
    ATTACK_PORT_ID,
    STAGE_SCALE,
    frameProps.isPortDriven(ATTACK_PORT_ID)
  )
  const drivenDecay = useDrivenControlValue(
    moduleId,
    DECAY_PORT_ID,
    STAGE_SCALE,
    frameProps.isPortDriven(DECAY_PORT_ID)
  )
  const drivenSustain = useDrivenControlValue(
    moduleId,
    SUSTAIN_PORT_ID,
    SUSTAIN_SCALE,
    frameProps.isPortDriven(SUSTAIN_PORT_ID)
  )
  const drivenRelease = useDrivenControlValue(
    moduleId,
    RELEASE_PORT_ID,
    STAGE_SCALE,
    frameProps.isPortDriven(RELEASE_PORT_ID)
  )

  useEffect(() => {
    const envelope = new Tone.Envelope({
      attack: DEFAULT_ATTACK_SECONDS,
      decay: DEFAULT_DECAY_SECONDS,
      sustain: DEFAULT_SUSTAIN,
      release: DEFAULT_RELEASE_SECONDS
    })
    const stageJacks = {
      [ATTACK_PORT_ID]: createSampledControlJack(),
      [DECAY_PORT_ID]: createSampledControlJack(),
      [SUSTAIN_PORT_ID]: createSampledControlJack(),
      [RELEASE_PORT_ID]: createSampledControlJack()
    }
    // The crossing carries the moment the voltage crossed, so what is scheduled is that
    // moment and not this one — which is what keeps an attack off the frame it was
    // noticed in.
    const gateJack = createGateJack(crossing => {
      setIsOpen(crossing.isOpen)
      const atTime = gateCrossingTime(crossing)
      if (crossing.isOpen) envelope.triggerAttack(atTime)
      else envelope.triggerRelease(atTime)
    })
    envelopeRef.current = envelope
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: envelope },
      inputs: {
        ...Object.fromEntries(Object.entries(stageJacks)
          .map(([portId, stageJack]) => [portId, stageJack.input])),
        [GATE_PORT_ID]: gateJack.input
      }
    })
    registerModuleEvents(moduleId, { emitters: {}, listeners: { [GATE_PORT_ID]: listenerRef.current } })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleEvents(moduleId)
      Object.values(stageJacks).forEach(stageJack => stageJack.dispose())
      gateJack.dispose()
      envelope.dispose()
      envelopeRef.current = null
      heldNoteNumbersRef.current = []
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // stage: a sampled jack has nothing to open, so what arrives replaces the control's
  // own figure rather than being summed with it.
  const attackInUse = drivenAttack ?? attackSeconds
  const decayInUse = drivenDecay ?? decaySeconds
  const sustainInUse = drivenSustain ?? sustain
  const releaseInUse = drivenRelease ?? releaseSeconds
  useEffect(() => {
    const envelope = envelopeRef.current
    if (envelope === null) return
    envelope.attack = attackInUse
    envelope.decay = decayInUse
    envelope.sustain = sustainInUse
    envelope.release = releaseInUse
  }, [attackInUse, decayInUse, sustainInUse, releaseInUse])

  useModuleSettingsReader<Settings>(moduleId, {
    attackSeconds,
    decaySeconds,
    sustain,
    releaseSeconds
  })

  return <SynthModule
    {...frameProps}
    title='Envelope'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: GATE_PORT_ID, name: 'gate', accepts: ['signal', 'note-stream'] }]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId={ATTACK_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setAttackDisplay(toggledParameterDisplay(attackDisplay))}>
          attack
        </button>
        <ParameterField
          controlScale={STAGE_SCALE}
          value={attackSeconds}
          display={attackDisplay}
          drivenValue={drivenAttack}
          unsetSliderValue={DEFAULT_ATTACK_SECONDS}
          onChanged={value => setAttackSeconds(value ?? DEFAULT_ATTACK_SECONDS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={DECAY_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setDecayDisplay(toggledParameterDisplay(decayDisplay))}>
          decay
        </button>
        <ParameterField
          controlScale={STAGE_SCALE}
          value={decaySeconds}
          display={decayDisplay}
          drivenValue={drivenDecay}
          unsetSliderValue={DEFAULT_DECAY_SECONDS}
          onChanged={value => setDecaySeconds(value ?? DEFAULT_DECAY_SECONDS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={SUSTAIN_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setSustainDisplay(toggledParameterDisplay(sustainDisplay))}>
          sustain
        </button>
        <ParameterField
          controlScale={SUSTAIN_SCALE}
          value={sustain}
          display={sustainDisplay}
          drivenValue={drivenSustain}
          unsetSliderValue={DEFAULT_SUSTAIN}
          onChanged={value => setSustain(value ?? DEFAULT_SUSTAIN)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={RELEASE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setReleaseDisplay(toggledParameterDisplay(releaseDisplay))}>
          release
        </button>
        <ParameterField
          controlScale={STAGE_SCALE}
          value={releaseSeconds}
          display={releaseDisplay}
          drivenValue={drivenRelease}
          unsetSliderValue={DEFAULT_RELEASE_SECONDS}
          onChanged={value => setReleaseSeconds(value ?? DEFAULT_RELEASE_SECONDS)}
        />
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>gate</span>
        <span className={c('value')}>{isOpen ? 'open' : 'closed'}</span>
      </div>
    </div>
  </SynthModule>
}
