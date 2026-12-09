import { type JSX, type RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import * as Tone from 'tone'
import type { ToneOscillatorType } from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ControlJack,
  createControlJack,
  createSampledControlJack,
  type SampledControlJack,
  useDrivenChoice,
  useDrivenControlValue,
  useDrivenSteppedControlValue
} from '../../audio/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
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
import {
  isOscillatorTypeChoice,
  MAX_PARTIAL_COUNT,
  OSCILLATOR_TYPE_CHOICES,
  type OscillatorTypeChoice
} from '../../synth/index.js'
import { useLoadedModuleSettings } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('oscillator-parameters')

const DEFAULT_OSCILLATOR_TYPE: OscillatorTypeChoice = 'sine'
const DEFAULT_PARTIAL_COUNT = 0
const DEFAULT_PARTIALS = '1, 0.5, 0.25'
const DEFAULT_PHASE_DEGREES = 0
const DEFAULT_COARSE_SEMITONES = 0

/** A hundred cents each way, which is a semitone: `fine` tunes an oscillator against
 * another, and whole semitones are `coarse`'s to carry. */
const MIN_DETUNE_CENTS = -100
const MAX_DETUNE_CENTS = 100

const MIN_COARSE_SEMITONES = -24
const MAX_COARSE_SEMITONES = 24
const CENTS_PER_SEMITONE = 100

const PARTIAL_COUNT_SCALE: ControlScale = {
  min: 0,
  max: MAX_PARTIAL_COUNT,
  curve: 'linear',
  step: 1
}

const COARSE_SCALE: ControlScale = {
  min: MIN_COARSE_SEMITONES,
  max: MAX_COARSE_SEMITONES,
  curve: 'linear',
  step: 1,
  unit: 'semitones'
}

const FINE_SCALE: ControlScale = {
  min: MIN_DETUNE_CENTS,
  max: MAX_DETUNE_CENTS,
  curve: 'linear',
  step: 1,
  unit: 'cents'
}

const PHASE_SCALE: ControlScale = {
  min: 0,
  max: 360,
  curve: 'linear',
  step: 1,
  unit: 'deg'
}

const TYPE_PORT_ID = 'type'
const PARTIALS_PORT_ID = 'partials'
const COARSE_PORT_ID = 'coarse'
const FINE_PORT_ID = 'fine'
const PHASE_PORT_ID = 'phase'

/** Tone spells the waveform and its partial count into one string — `sine4` — and reads
 * `custom` off the `partials` array instead of a named curve. */
function composeOscillatorType (
  oscillatorType: OscillatorTypeChoice,
  partialCount: number
): ToneOscillatorType {
  if (oscillatorType === 'custom') return 'custom'
  return (partialCount === 0 ? oscillatorType : `${oscillatorType}${partialCount}`) as ToneOscillatorType
}

function parsePartials (partials: string): number[] {
  return partials
    .split(',')
    .map(amplitude => Number(amplitude.trim()))
    .filter(amplitude => Number.isFinite(amplitude))
}

export type OscillatorSettings = {
  oscillatorType: OscillatorTypeChoice
  partialCount: number
  partials: string
  phaseDegrees: number
  coarseSemitones: number
  detuneCents: number | null
}

export type OscillatorParameterJacks = {
  /** Under their port ids, for the module to register beside its own. */
  inputs: Record<string, Tone.ToneAudioNode>
  coarse: ControlJack
  fine: ControlJack
  dispose: () => void
}

/** **One set of jacks however many oscillators there are**: `coarse` and `fine` fan out
 * to every oscillator's `detune`, and the three sampled jacks are read once for all of
 * them. Built in the module's own effect, beside the oscillators it reaches. */
export function createOscillatorParameterJacks (oscillators: Tone.Oscillator[]): OscillatorParameterJacks {
  // `coarse` reads in semitones and `detune` takes cents, so the jack converts twice:
  // the shaper into the control's own terms, then this gain into the parameter's.
  const coarseJack = createControlJack(COARSE_SCALE)
  const coarseCents = new Tone.Gain(CENTS_PER_SEMITONE)
  coarseJack.gate.connect(coarseCents)
  const fineJack = createControlJack(FINE_SCALE)
  oscillators.forEach(oscillator => {
    coarseCents.connect(oscillator.detune)
    fineJack.gate.connect(oscillator.detune)
  })
  const sampledJacks: Record<string, SampledControlJack> = {
    [TYPE_PORT_ID]: createSampledControlJack(),
    [PARTIALS_PORT_ID]: createSampledControlJack(),
    [PHASE_PORT_ID]: createSampledControlJack()
  }
  return {
    inputs: {
      [COARSE_PORT_ID]: coarseJack.input,
      [FINE_PORT_ID]: fineJack.input,
      ...Object.fromEntries(Object.entries(sampledJacks)
        .map(([portId, sampledJack]) => [portId, sampledJack.input]))
    },
    coarse: coarseJack,
    fine: fineJack,
    dispose: () => {
      coarseJack.dispose()
      coarseCents.dispose()
      fineJack.dispose()
      Object.values(sampledJacks).forEach(sampledJack => sampledJack.dispose())
    }
  }
}

type Options = {
  moduleId: string
  isPortDriven: (portId: string) => boolean
  oscillatorsRef: RefObject<Tone.Oscillator[]>
  jacksRef: RefObject<OscillatorParameterJacks | null>
  /** Changes whenever the module rebuilds its oscillators, so the values are written
   * onto the new ones. */
  oscillatorCount: number
}

/** **What a `VCO` and a `Poly VCO` share, written once**: the waveform, the partials,
 * the tuning and the phase, with their jacks. Called after the module's own effect, so
 * the oscillators and jacks it reaches through the refs already exist. */
export function useOscillatorParameters ({
  moduleId,
  isPortDriven,
  oscillatorsRef,
  jacksRef,
  oscillatorCount
}: Options): { settings: OscillatorSettings, rows: JSX.Element } {
  const loaded = useLoadedModuleSettings<OscillatorSettings>(moduleId)
  const [oscillatorType, setOscillatorType] = useState(loaded?.oscillatorType ?? DEFAULT_OSCILLATOR_TYPE)
  const [partialCount, setPartialCount] = useState(loaded?.partialCount ?? DEFAULT_PARTIAL_COUNT)
  const [partials, setPartials] = useState(loaded?.partials ?? DEFAULT_PARTIALS)
  const [phaseDegrees, setPhaseDegrees] = useState(loaded?.phaseDegrees ?? DEFAULT_PHASE_DEGREES)
  const [coarseSemitones, setCoarseSemitones] = useState(loaded?.coarseSemitones ?? DEFAULT_COARSE_SEMITONES)
  const [detuneCents, setDetuneCents] = useState<number | null>(loaded?.detuneCents ?? null)
  const [partialCountDisplay, setPartialCountDisplay] = useState<ParameterDisplay>('range')
  const [coarseDisplay, setCoarseDisplay] = useState<ParameterDisplay>('range')
  const [fineDisplay, setFineDisplay] = useState<ParameterDisplay>('range')
  const [phaseDisplay, setPhaseDisplay] = useState<ParameterDisplay>('range')

  const isTypeDriven = isPortDriven(TYPE_PORT_ID)
  const isCoarseDriven = isPortDriven(COARSE_PORT_ID)
  const isFineDriven = isPortDriven(FINE_PORT_ID)
  const drivenOscillatorType = useDrivenChoice(moduleId, TYPE_PORT_ID, OSCILLATOR_TYPE_CHOICES, isTypeDriven)
  const drivenPartialCount = useDrivenSteppedControlValue(
    moduleId,
    PARTIALS_PORT_ID,
    PARTIAL_COUNT_SCALE,
    isPortDriven(PARTIALS_PORT_ID)
  )
  const drivenCoarse = useDrivenControlValue(moduleId, COARSE_PORT_ID, COARSE_SCALE, isCoarseDriven)
  const drivenFine = useDrivenControlValue(moduleId, FINE_PORT_ID, FINE_SCALE, isFineDriven)
  const drivenPhase = useDrivenControlValue(moduleId, PHASE_PORT_ID, PHASE_SCALE, isPortDriven(PHASE_PORT_ID))

  // **Two parameters, one `Param`.** `coarse` and `fine` both land on `detune`, so each
  // speaks into it exactly once — as a value while its own jack is empty, as a signal
  // while a cable is in. What the `Param` holds is the sum of the undriven ones.
  useEffect(() => {
    const jacks = jacksRef.current
    if (jacks === null) return
    jacks.coarse.gate.gain.value = isCoarseDriven ? 1 : 0
    jacks.fine.gate.gain.value = isFineDriven ? 1 : 0
    oscillatorsRef.current?.forEach(oscillator => {
      oscillator.detune.value = (isCoarseDriven ? 0 : coarseSemitones * CENTS_PER_SEMITONE)
        + (isFineDriven ? 0 : (detuneCents ?? 0))
    })
  }, [isCoarseDriven, isFineDriven, coarseSemitones, detuneCents, oscillatorCount])

  const phaseInUse = drivenPhase ?? phaseDegrees
  const oscillatorTypeInUse = drivenOscillatorType ?? oscillatorType
  const partialCountInUse = drivenPartialCount ?? partialCount
  useEffect(() => {
    oscillatorsRef.current?.forEach(oscillator => {
      if (oscillatorTypeInUse === 'custom') oscillator.partials = parsePartials(partials)
      else oscillator.type = composeOscillatorType(oscillatorTypeInUse, partialCountInUse)
      oscillator.phase = phaseInUse
    })
  }, [oscillatorTypeInUse, partialCountInUse, partials, phaseInUse, oscillatorCount])

  const rows = <>
    <ModuleRow>
      <ControlPort portId={TYPE_PORT_ID} accepts={['signal']} />
      <ModuleRowName>type</ModuleRowName>
      <ChoiceField
        value={oscillatorType}
        options={OSCILLATOR_TYPE_CHOICES}
        isDriven={isTypeDriven}
        drivenValue={drivenOscillatorType}
        onChanged={chosen => { if (isOscillatorTypeChoice(chosen)) setOscillatorType(chosen) }}
      />
    </ModuleRow>
    {/* `custom` reads its shape off the `partials` text instead of a count, so the
        count's row — and the hole in it — belong to the waveform in use, cable or not. */}
    {oscillatorTypeInUse !== 'custom' && <ModuleRow>
      <ControlPort portId={PARTIALS_PORT_ID} accepts={['signal']} />
      <ModuleRowName
        onClicked={() => setPartialCountDisplay(toggledParameterDisplay(partialCountDisplay))}>
        partials
      </ModuleRowName>
      <ParameterField
        controlScale={PARTIAL_COUNT_SCALE}
        value={partialCount}
        display={partialCountDisplay}
        drivenValue={drivenPartialCount}
        unsetSliderValue={DEFAULT_PARTIAL_COUNT}
        onChanged={value => setPartialCount(value ?? DEFAULT_PARTIAL_COUNT)}
      />
      <span className={c('partials-hint')}>{partialCountInUse === 0 ? 'all' : ''}</span>
    </ModuleRow>}
    {oscillatorTypeInUse === 'custom' && <ModuleRow labelsItsField>
      <ModuleRowName>partials</ModuleRowName>
      <input
        className={c('partials-field')}
        type='text'
        value={partials}
        onInput={e => setPartials(e.currentTarget.value)}
      />
    </ModuleRow>}
    <ModuleRow>
      <ControlPort portId={COARSE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setCoarseDisplay(toggledParameterDisplay(coarseDisplay))}>
        coarse
      </ModuleRowName>
      <ParameterField
        controlScale={COARSE_SCALE}
        value={coarseSemitones}
        showsPositiveSign
        display={coarseDisplay}
        drivenValue={drivenCoarse}
        unsetSliderValue={DEFAULT_COARSE_SEMITONES}
        onChanged={value => setCoarseSemitones(value ?? DEFAULT_COARSE_SEMITONES)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={FINE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setFineDisplay(toggledParameterDisplay(fineDisplay))}>
        fine
      </ModuleRowName>
      <ParameterField
        controlScale={FINE_SCALE}
        value={detuneCents}
        showsPositiveSign
        display={fineDisplay}
        drivenValue={drivenFine}
        unsetSliderValue={0}
        onChanged={setDetuneCents}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={PHASE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setPhaseDisplay(toggledParameterDisplay(phaseDisplay))}>
        phase
      </ModuleRowName>
      <ParameterField
        controlScale={PHASE_SCALE}
        value={phaseDegrees}
        display={phaseDisplay}
        drivenValue={drivenPhase}
        unsetSliderValue={DEFAULT_PHASE_DEGREES}
        onChanged={value => setPhaseDegrees(value ?? DEFAULT_PHASE_DEGREES)}
      />
    </ModuleRow>
  </>

  return {
    settings: { oscillatorType, partialCount, partials, phaseDegrees, coarseSemitones, detuneCents },
    rows
  }
}
