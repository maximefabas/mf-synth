import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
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
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('envelope-module')

const GATE_PORT_ID = 'gate'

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
 * **`Tone.Envelope` and not `Tone.AmplitudeEnvelope`**: the second is an envelope fused
 * with its own gain stage, sitting in the audio path, which no rack has and which would
 * make the `VCA` beside it redundant. Nothing audio passes through here.
 *
 * **A cable sums with the control it lands on**, so a `VCA` an envelope is to open wants
 * its own gain at 0 — the knob is what the voltage is added to, not a limit on it.
 *
 * Its four stages are plain Tone properties rather than `Param`s, so they are numeric
 * controls: there is nothing for a `connect()` call to reach, and a number written
 * through the setter is unit correct where a signal summed into it would not be. */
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
    if (portEvent.kind === 'gate') {
      setIsOpen(portEvent.isOpen)
      if (portEvent.isOpen) envelope.triggerAttack()
      else envelope.triggerRelease()
      return
    }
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
  const numericValues = useNumericControls(moduleId, {
    attack: { min: MIN_STAGE_SECONDS, max: MAX_STAGE_SECONDS, step: 0.001, apply: setAttackSeconds },
    decay: { min: MIN_STAGE_SECONDS, max: MAX_STAGE_SECONDS, step: 0.001, apply: setDecaySeconds },
    sustain: { min: 0, max: 1, step: 0.01, apply: setSustain },
    release: { min: MIN_STAGE_SECONDS, max: MAX_STAGE_SECONDS, step: 0.001, apply: setReleaseSeconds }
  })

  useEffect(() => {
    const envelope = new Tone.Envelope({
      attack: DEFAULT_ATTACK_SECONDS,
      decay: DEFAULT_DECAY_SECONDS,
      sustain: DEFAULT_SUSTAIN,
      release: DEFAULT_RELEASE_SECONDS
    })
    envelopeRef.current = envelope
    registerModuleAudio(moduleId, { outputs: { [OUTPUT_PORT_ID]: envelope }, inputs: {} })
    registerModuleEvents(moduleId, { emitters: {}, listeners: { [GATE_PORT_ID]: listenerRef.current } })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleEvents(moduleId)
      envelope.dispose()
      envelopeRef.current = null
      heldNoteNumbersRef.current = []
    }
  }, [moduleId])

  useEffect(() => {
    const envelope = envelopeRef.current
    if (envelope === null) return
    envelope.attack = attackSeconds
    envelope.decay = decaySeconds
    envelope.sustain = sustain
    envelope.release = releaseSeconds
  }, [attackSeconds, decaySeconds, sustain, releaseSeconds])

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
    inPorts={[{ id: GATE_PORT_ID, name: 'gate', accepts: ['gate', 'note-stream'] }]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId='attack' accepts={['numeric']} />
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
          drivenValue={numericValues.attack ?? null}
          unsetSliderValue={DEFAULT_ATTACK_SECONDS}
          onChanged={value => setAttackSeconds(value ?? DEFAULT_ATTACK_SECONDS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='decay' accepts={['numeric']} />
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
          drivenValue={numericValues.decay ?? null}
          unsetSliderValue={DEFAULT_DECAY_SECONDS}
          onChanged={value => setDecaySeconds(value ?? DEFAULT_DECAY_SECONDS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='sustain' accepts={['numeric']} />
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
          drivenValue={numericValues.sustain ?? null}
          unsetSliderValue={DEFAULT_SUSTAIN}
          onChanged={value => setSustain(value ?? DEFAULT_SUSTAIN)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='release' accepts={['numeric']} />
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
          drivenValue={numericValues.release ?? null}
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
