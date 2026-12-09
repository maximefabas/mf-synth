import { type JSX, type RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  createSampledControlJack,
  type SampledControlJack,
  useDrivenControlValue
} from '../../audio/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  ControlPort,
  ModuleRow,
  ModuleRowName
} from '../SynthModule/index.js'
import { useLoadedModuleSettings } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'

const ATTACK_PORT_ID = 'attack'
const DECAY_PORT_ID = 'decay'
const SUSTAIN_PORT_ID = 'sustain'
const RELEASE_PORT_ID = 'release'

const MIN_STAGE_SECONDS = 0.001
/** An hour, so a release can hold a note for as long as anyone listens. Tone bounds a
 * stage below at zero and nowhere above. */
const MAX_STAGE_SECONDS = 3600

const DEFAULT_ATTACK_SECONDS = 0.01
const DEFAULT_DECAY_SECONDS = 0.1
const DEFAULT_SUSTAIN = 0.5
const DEFAULT_RELEASE_SECONDS = 1

/** Exponential: a millisecond matters at the short end and a minute does not at the long
 * one, so equal travel multiplies the time — the middle of the travel is about two
 * seconds. */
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

export type EnvelopeSettings = {
  attackSeconds: number
  decaySeconds: number
  sustain: number
  releaseSeconds: number
}

const FADE_CURVE_POINT_COUNT = 256

/** Sixty decibels down, which is what a stage time measures: the fade is straight in
 * decibels from where it starts to here, and the last stretch lands on its target. */
const FADE_FLOOR_RATIO = 0.001

/** From 1 to 0, straight in decibels down to -60 dB and then onto zero. */
function sixtyDecibelFadeCurve (): number[] {
  return Array.from({ length: FADE_CURVE_POINT_COUNT }, (unusedValue, pointIndex) => {
    const progress = pointIndex / (FADE_CURVE_POINT_COUNT - 1)
    return (Math.pow(FADE_FLOOR_RATIO, progress) - FADE_FLOOR_RATIO) / (1 - FADE_FLOOR_RATIO)
  })
}

/** **Decay and release are curves of their own, because Tone's `exponential` ones do not
 * last.** Both approach their target with a time constant of `ln(time + 1) / ln(200)`, so
 * an hour is a 1.5 s time constant and is over within seconds. An array curve is played
 * over exactly the stage's time: Tone takes one for the release, and refuses one for the
 * decay — so the decay is scheduled here, after Tone has run the attack with no decay of
 * its own. */
class StageTimedEnvelope extends Tone.Envelope {
  override triggerAttack (time?: Tone.Unit.Time, velocity: Tone.Unit.NormalRange = 1): this {
    const startTime = this.toSeconds(time)
    const decaySeconds = this.toSeconds(this.decay)
    // Tone shortens an attack that starts above zero by the distance already covered, and
    // the decay has to start where that attack ends.
    const levelAtStart = this.getValueAtTime(startTime)
    const fullAttackSeconds = this.toSeconds(this.attack)
    const attackSeconds = levelAtStart > 0 ? (1 - levelAtStart) * fullAttackSeconds : fullAttackSeconds
    this.decay = 0
    super.triggerAttack(startTime, velocity)
    this.decay = decaySeconds
    if (decaySeconds === 0 || this.sustain >= 1) return this
    const sustain = this.sustain
    const decayCurve = sixtyDecibelFadeCurve().map(fade => sustain + ((1 - sustain) * fade))
    const decayStart = startTime + (attackSeconds < this.sampleTime ? 0 : attackSeconds)
    this._sig.setValueCurveAtTime(decayCurve, decayStart, decaySeconds, velocity)
    return this
  }
}

/** A `Tone.Envelope` whose 0-to-1 output is turned into full scale, which is what a cable
 * carries: closed is the bottom of whatever it drives and the peak is the top. */
export function createFullScaleEnvelope (): { envelope: Tone.Envelope, output: Tone.GainToAudio } {
  const envelope = new StageTimedEnvelope({
    attack: DEFAULT_ATTACK_SECONDS,
    decay: DEFAULT_DECAY_SECONDS,
    sustain: DEFAULT_SUSTAIN,
    release: DEFAULT_RELEASE_SECONDS,
    releaseCurve: sixtyDecibelFadeCurve()
  })
  const output = new Tone.GainToAudio()
  envelope.connect(output)
  return { envelope, output }
}

export type EnvelopeParameterJacks = {
  /** Under their port ids, for the module to register beside its own. */
  inputs: Record<string, Tone.ToneAudioNode>
  dispose: () => void
}

/** The four stages are plain Tone properties rather than `Param`s, so each jack is a
 * sampled one, read once a frame and written to every envelope at once. */
export function createEnvelopeParameterJacks (): EnvelopeParameterJacks {
  const stageJacks: Record<string, SampledControlJack> = {
    [ATTACK_PORT_ID]: createSampledControlJack(),
    [DECAY_PORT_ID]: createSampledControlJack(),
    [SUSTAIN_PORT_ID]: createSampledControlJack(),
    [RELEASE_PORT_ID]: createSampledControlJack()
  }
  return {
    inputs: Object.fromEntries(Object.entries(stageJacks)
      .map(([portId, stageJack]) => [portId, stageJack.input])),
    dispose: () => Object.values(stageJacks).forEach(stageJack => stageJack.dispose())
  }
}

type Options = {
  moduleId: string
  isPortDriven: (portId: string) => boolean
  envelopesRef: RefObject<Tone.Envelope[]>
  /** Changes whenever the module rebuilds its envelopes, so the stages are written onto
   * the new ones. */
  envelopeCount: number
}

/** **What an `Envelope` and a `Poly Envelope` share, written once**: the four stages and
 * their jacks. Called after the module's own effect, so the envelopes it reaches through
 * the ref already exist. */
export function useEnvelopeParameters ({
  moduleId,
  isPortDriven,
  envelopesRef,
  envelopeCount
}: Options): { settings: EnvelopeSettings, rows: JSX.Element } {
  const loaded = useLoadedModuleSettings<EnvelopeSettings>(moduleId)
  const [attackSeconds, setAttackSeconds] = useState(loaded?.attackSeconds ?? DEFAULT_ATTACK_SECONDS)
  const [decaySeconds, setDecaySeconds] = useState(loaded?.decaySeconds ?? DEFAULT_DECAY_SECONDS)
  const [sustain, setSustain] = useState(loaded?.sustain ?? DEFAULT_SUSTAIN)
  const [releaseSeconds, setReleaseSeconds] = useState(loaded?.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
  const [attackDisplay, setAttackDisplay] = useState<ParameterDisplay>('range')
  const [decayDisplay, setDecayDisplay] = useState<ParameterDisplay>('range')
  const [sustainDisplay, setSustainDisplay] = useState<ParameterDisplay>('range')
  const [releaseDisplay, setReleaseDisplay] = useState<ParameterDisplay>('range')

  const drivenAttack = useDrivenControlValue(moduleId, ATTACK_PORT_ID, STAGE_SCALE, isPortDriven(ATTACK_PORT_ID))
  const drivenDecay = useDrivenControlValue(moduleId, DECAY_PORT_ID, STAGE_SCALE, isPortDriven(DECAY_PORT_ID))
  const drivenSustain = useDrivenControlValue(moduleId, SUSTAIN_PORT_ID, SUSTAIN_SCALE, isPortDriven(SUSTAIN_PORT_ID))
  const drivenRelease = useDrivenControlValue(moduleId, RELEASE_PORT_ID, STAGE_SCALE, isPortDriven(RELEASE_PORT_ID))

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // stage: a sampled jack has nothing to open, so what arrives replaces the control's
  // own figure rather than being summed with it.
  const attackInUse = drivenAttack ?? attackSeconds
  const decayInUse = drivenDecay ?? decaySeconds
  const sustainInUse = drivenSustain ?? sustain
  const releaseInUse = drivenRelease ?? releaseSeconds
  useEffect(() => {
    envelopesRef.current?.forEach(envelope => {
      envelope.attack = attackInUse
      envelope.decay = decayInUse
      envelope.sustain = sustainInUse
      envelope.release = releaseInUse
    })
  }, [attackInUse, decayInUse, sustainInUse, releaseInUse, envelopeCount])

  const rows = <>
    <ModuleRow>
      <ControlPort portId={ATTACK_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setAttackDisplay(toggledParameterDisplay(attackDisplay))}>
        attack
      </ModuleRowName>
      <ParameterField
        controlScale={STAGE_SCALE}
        value={attackSeconds}
        display={attackDisplay}
        drivenValue={drivenAttack}
        unsetSliderValue={DEFAULT_ATTACK_SECONDS}
        onChanged={value => setAttackSeconds(value ?? DEFAULT_ATTACK_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={DECAY_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setDecayDisplay(toggledParameterDisplay(decayDisplay))}>
        decay
      </ModuleRowName>
      <ParameterField
        controlScale={STAGE_SCALE}
        value={decaySeconds}
        display={decayDisplay}
        drivenValue={drivenDecay}
        unsetSliderValue={DEFAULT_DECAY_SECONDS}
        onChanged={value => setDecaySeconds(value ?? DEFAULT_DECAY_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={SUSTAIN_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setSustainDisplay(toggledParameterDisplay(sustainDisplay))}>
        sustain
      </ModuleRowName>
      <ParameterField
        controlScale={SUSTAIN_SCALE}
        value={sustain}
        display={sustainDisplay}
        drivenValue={drivenSustain}
        unsetSliderValue={DEFAULT_SUSTAIN}
        onChanged={value => setSustain(value ?? DEFAULT_SUSTAIN)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={RELEASE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setReleaseDisplay(toggledParameterDisplay(releaseDisplay))}>
        release
      </ModuleRowName>
      <ParameterField
        controlScale={STAGE_SCALE}
        value={releaseSeconds}
        display={releaseDisplay}
        drivenValue={drivenRelease}
        unsetSliderValue={DEFAULT_RELEASE_SECONDS}
        onChanged={value => setReleaseSeconds(value ?? DEFAULT_RELEASE_SECONDS)}
      />
    </ModuleRow>
  </>

  return {
    settings: { attackSeconds, decaySeconds, sustain, releaseSeconds },
    rows
  }
}
