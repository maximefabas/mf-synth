import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ControlJack,
  createControlJack,
  createSampledControlJack,
  registerModuleAudio,
  type SampledControlJack,
  unregisterModuleAudio,
  useDrivenChoice,
  useDrivenControlValue,
  useDrivenSteppedControlValue
} from '../../audio/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  SynthModule
} from '../SynthModule/index.js'
import type { ToneOscillatorType } from 'tone'
import {
  isOscillatorTypeChoice,
  OUTPUT_PORT_ID,
  OUTPUT_PORT_NAME,
  MAX_PARTIAL_COUNT,
  OSCILLATOR_FREQUENCY_SCALE,
  OSCILLATOR_TYPE_CHOICES,
  type OscillatorTypeChoice
} from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('vco-module')

const DEFAULT_OSCILLATOR_TYPE: OscillatorTypeChoice = 'sine'
const DEFAULT_PARTIAL_COUNT = 0
const DEFAULT_PARTIALS = '1, 0.5, 0.25'
const DEFAULT_PHASE_DEGREES = 0

const DEFAULT_FREQUENCY_HERTZ = 440

/** A hundred cents each way, which is a semitone: `fine` tunes an oscillator against
 * another, and whole semitones are `coarse`'s to carry. */
const MIN_DETUNE_CENTS = -100
const MAX_DETUNE_CENTS = 100

const MIN_COARSE_SEMITONES = -24
const MAX_COARSE_SEMITONES = 24
const DEFAULT_COARSE_SEMITONES = 0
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

type PortId = 'frequency'

const DEFAULT_PORT_DISPLAYS: Record<PortId, ParameterDisplay> = {
  frequency: 'range'
}

const COARSE_PORT_ID = 'coarse'
const FINE_PORT_ID = 'fine'
const PHASE_PORT_ID = 'phase'
const TYPE_PORT_ID = 'type'
const PARTIALS_PORT_ID = 'partials'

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

// [WIP] Tone holds one `type` string where this holds two fields: the waveform and the
// partial count are spelled into it together ("sine4"), and `custom` reads the shape off
// `partials` instead. Composing the string belongs with building the node.
type Settings = {
  oscillatorType: OscillatorTypeChoice
  partialCount: number
  partials: string
  phaseDegrees: number
  frequencyHertz: number
  coarseSemitones: number
  detuneCents: number | null
}

/** A voltage-controlled oscillator and nothing more: it makes a waveform at a frequency
 * and a patch moves that frequency three ways. It carries no level and no mute — a
 * numeric-only attenuator is not something a rack VCO has, and what a signal is worth
 * downstream is a `VCA`'s business.
 *
 * **`frequency` is where a keyboard's pitch out lands**, in hertz. `coarse` and `fine`
 * are the tuning, in semitones and in cents, and both take a cable of their own — which
 * is how a note a keyboard is already deciding gets bent without `frequency` being
 * touched. `type` and `partials` stay numeric, being a choice in a list and a count of
 * whole partials. */
export function VcoModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [oscillatorType, setOscillatorType] = useState(loaded?.oscillatorType ?? DEFAULT_OSCILLATOR_TYPE)
  const [partialCount, setPartialCount] = useState(loaded?.partialCount ?? DEFAULT_PARTIAL_COUNT)
  const [partials, setPartials] = useState(loaded?.partials ?? DEFAULT_PARTIALS)
  const [phaseDegrees, setPhaseDegrees] = useState(loaded?.phaseDegrees ?? DEFAULT_PHASE_DEGREES)
  const [frequencyHertz, setFrequencyHertz] = useState(loaded?.frequencyHertz ?? DEFAULT_FREQUENCY_HERTZ)
  const [coarseSemitones, setCoarseSemitones] = useState(loaded?.coarseSemitones ?? DEFAULT_COARSE_SEMITONES)
  const [coarseDisplay, setCoarseDisplay] = useState<ParameterDisplay>('range')
  const [fineDisplay, setFineDisplay] = useState<ParameterDisplay>('range')
  const [detuneCents, setDetuneCents] = useState<number | null>(loaded?.detuneCents ?? null)
  const [portDisplays, setPortDisplays] = useState(DEFAULT_PORT_DISPLAYS)
  const oscillatorRef = useRef<Tone.Oscillator | null>(null)
  const frequencyJackRef = useRef<ControlJack | null>(null)
  const coarseJackRef = useRef<ControlJack | null>(null)
  const fineJackRef = useRef<ControlJack | null>(null)
  const phaseJackRef = useRef<SampledControlJack | null>(null)
  const typeJackRef = useRef<SampledControlJack | null>(null)
  const partialCountJackRef = useRef<SampledControlJack | null>(null)

  const { moduleId } = frameProps
  const drivenOscillatorType = useDrivenChoice(
    moduleId,
    TYPE_PORT_ID,
    OSCILLATOR_TYPE_CHOICES,
    frameProps.isPortDriven(TYPE_PORT_ID)
  )
  const drivenPartialCount = useDrivenSteppedControlValue(
    moduleId,
    PARTIALS_PORT_ID,
    PARTIAL_COUNT_SCALE,
    frameProps.isPortDriven(PARTIALS_PORT_ID)
  )
  const isCoarseDriven = frameProps.isPortDriven(COARSE_PORT_ID)
  const isFineDriven = frameProps.isPortDriven(FINE_PORT_ID)
  const drivenFrequency = useDrivenControlValue(
    moduleId,
    'frequency',
    OSCILLATOR_FREQUENCY_SCALE,
    frameProps.isPortDriven('frequency')
  )
  const drivenCoarse = useDrivenControlValue(moduleId, COARSE_PORT_ID, COARSE_SCALE, isCoarseDriven)
  const drivenFine = useDrivenControlValue(moduleId, FINE_PORT_ID, FINE_SCALE, isFineDriven)
  const drivenPhase = useDrivenControlValue(
    moduleId,
    PHASE_PORT_ID,
    PHASE_SCALE,
    frameProps.isPortDriven(PHASE_PORT_ID)
  )

  useEffect(() => {
    const oscillator = new Tone.Oscillator({ frequency: DEFAULT_FREQUENCY_HERTZ, type: DEFAULT_OSCILLATOR_TYPE })
    oscillator.start()
    const frequencyJack = createControlJack(OSCILLATOR_FREQUENCY_SCALE)
    frequencyJack.gate.connect(oscillator.frequency)
    // `coarse` reads in semitones and `detune` takes cents, so the jack converts twice:
    // the shaper into the control's own terms, then this gain into the parameter's.
    const coarseJack = createControlJack(COARSE_SCALE)
    const coarseCents = new Tone.Gain(CENTS_PER_SEMITONE)
    coarseJack.gate.connect(coarseCents)
    coarseCents.connect(oscillator.detune)
    const fineJack = createControlJack(FINE_SCALE)
    fineJack.gate.connect(oscillator.detune)
    const phaseJack = createSampledControlJack()
    const typeJack = createSampledControlJack()
    const partialCountJack = createSampledControlJack()
    oscillatorRef.current = oscillator
    frequencyJackRef.current = frequencyJack
    coarseJackRef.current = coarseJack
    fineJackRef.current = fineJack
    phaseJackRef.current = phaseJack
    typeJackRef.current = typeJack
    partialCountJackRef.current = partialCountJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: oscillator },
      inputs: {
        frequency: frequencyJack.input,
        [COARSE_PORT_ID]: coarseJack.input,
        [FINE_PORT_ID]: fineJack.input,
        [PHASE_PORT_ID]: phaseJack.input,
        [TYPE_PORT_ID]: typeJack.input,
        [PARTIALS_PORT_ID]: partialCountJack.input
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      frequencyJack.dispose()
      coarseJack.dispose()
      coarseCents.dispose()
      fineJack.dispose()
      phaseJack.dispose()
      typeJack.dispose()
      partialCountJack.dispose()
      oscillator.dispose()
      oscillatorRef.current = null
      frequencyJackRef.current = null
      coarseJackRef.current = null
      fineJackRef.current = null
      phaseJackRef.current = null
      typeJackRef.current = null
      partialCountJackRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  const isFrequencyDriven = frameProps.isPortDriven('frequency')
  useEffect(() => {
    const oscillator = oscillatorRef.current
    const frequencyJack = frequencyJackRef.current
    if (oscillator === null || frequencyJack === null) return
    frequencyJack.gate.gain.value = isFrequencyDriven ? 1 : 0
    oscillator.frequency.value = isFrequencyDriven ? 0 : frequencyHertz
  }, [isFrequencyDriven, frequencyHertz])

  // **Two parameters, one `Param`.** `coarse` and `fine` both land on `detune`, so each
  // speaks into it exactly once — as a value while its own jack is empty, as a signal
  // while a cable is in. What the `Param` holds is the sum of the undriven ones.
  useEffect(() => {
    const oscillator = oscillatorRef.current
    const coarseJack = coarseJackRef.current
    const fineJack = fineJackRef.current
    if (oscillator === null || coarseJack === null || fineJack === null) return
    coarseJack.gate.gain.value = isCoarseDriven ? 1 : 0
    fineJack.gate.gain.value = isFineDriven ? 1 : 0
    oscillator.detune.value = (isCoarseDriven ? 0 : coarseSemitones * CENTS_PER_SEMITONE)
      + (isFineDriven ? 0 : (detuneCents ?? 0))
  }, [isCoarseDriven, isFineDriven, coarseSemitones, detuneCents])

  const phaseInUse = drivenPhase ?? phaseDegrees
  const oscillatorTypeInUse = drivenOscillatorType ?? oscillatorType
  const partialCountInUse = drivenPartialCount ?? partialCount
  useEffect(() => {
    const oscillator = oscillatorRef.current
    if (oscillator === null) return
    if (oscillatorTypeInUse === 'custom') oscillator.partials = parsePartials(partials)
    else oscillator.type = composeOscillatorType(oscillatorTypeInUse, partialCountInUse)
    oscillator.phase = phaseInUse
  }, [oscillatorTypeInUse, partialCountInUse, partials, phaseInUse])
  const [partialCountDisplay, setPartialCountDisplay] = useState<ParameterDisplay>('range')
  const [phaseDisplay, setPhaseDisplay] = useState<ParameterDisplay>('range')

  function togglePortDisplay (portId: PortId): void {
    setPortDisplays(current => ({
      ...current,
      [portId]: toggledParameterDisplay(current[portId])
    }))
  }

  useModuleSettingsReader<Settings>(frameProps.moduleId, {
    oscillatorType,
    partialCount,
    partials,
    phaseDegrees,
    frequencyHertz,
    coarseSemitones,
    detuneCents
  })

  return <SynthModule
    {...frameProps}
    title='VCO'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: 'frequency',
        name: 'frequency',
        accepts: ['signal'],
        onNameClicked: () => togglePortDisplay('frequency'),
        control: <ParameterField
          controlScale={OSCILLATOR_FREQUENCY_SCALE}
          value={frequencyHertz}
          display={portDisplays.frequency}
          drivenValue={drivenFrequency}
          unsetSliderValue={DEFAULT_FREQUENCY_HERTZ}
          onChanged={value => setFrequencyHertz(value ?? DEFAULT_FREQUENCY_HERTZ)}
        />
      }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId={TYPE_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>type</span>
        <ChoiceField
          value={oscillatorType}
          options={OSCILLATOR_TYPE_CHOICES}
          isDriven={frameProps.isPortDriven(TYPE_PORT_ID)}
          drivenValue={drivenOscillatorType}
          onChanged={chosen => { if (isOscillatorTypeChoice(chosen)) setOscillatorType(chosen) }}
        />
      </div>
      {/* `custom` reads its shape off the `partials` text instead of a count, so the
          count's row — and the hole in it — belong to the waveform in use, cable or not. */}
      {oscillatorTypeInUse !== 'custom' && <div className={c('control')}>
        <ControlPort portId={PARTIALS_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setPartialCountDisplay(toggledParameterDisplay(partialCountDisplay))}>
          partials
        </button>
        <ParameterField
          controlScale={PARTIAL_COUNT_SCALE}
          value={partialCount}
          display={partialCountDisplay}
          drivenValue={drivenPartialCount}
          unsetSliderValue={DEFAULT_PARTIAL_COUNT}
          onChanged={value => setPartialCount(value ?? DEFAULT_PARTIAL_COUNT)}
        />
        <span className={c('control-hint')}>{partialCountInUse === 0 ? 'all' : ''}</span>
      </div>}
      {oscillatorTypeInUse === 'custom' && <label className={c('control')}>
        <span className={c('control-name')}>partials</span>
        <input
          className={c('control-wide-field')}
          type='text'
          value={partials}
          onInput={e => setPartials(e.currentTarget.value)}
        />
      </label>}
      <div className={c('control')}>
        <ControlPort portId={COARSE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setCoarseDisplay(toggledParameterDisplay(coarseDisplay))}>
          coarse
        </button>
        <ParameterField
          controlScale={COARSE_SCALE}
          value={coarseSemitones}
          showsPositiveSign
          display={coarseDisplay}
          drivenValue={drivenCoarse}
          unsetSliderValue={DEFAULT_COARSE_SEMITONES}
          onChanged={value => setCoarseSemitones(value ?? DEFAULT_COARSE_SEMITONES)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={FINE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setFineDisplay(toggledParameterDisplay(fineDisplay))}>
          fine
        </button>
        <ParameterField
          controlScale={FINE_SCALE}
          value={detuneCents}
          showsPositiveSign
          display={fineDisplay}
          drivenValue={drivenFine}
          unsetSliderValue={0}
          onChanged={setDetuneCents}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={PHASE_PORT_ID} accepts={['signal']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setPhaseDisplay(toggledParameterDisplay(phaseDisplay))}>
          phase
        </button>
        <ParameterField
          controlScale={PHASE_SCALE}
          value={phaseDegrees}
          display={phaseDisplay}
          drivenValue={drivenPhase}
          unsetSliderValue={DEFAULT_PHASE_DEGREES}
          onChanged={value => setPhaseDegrees(value ?? DEFAULT_PHASE_DEGREES)}
        />
      </div>
    </div>
  </SynthModule>
}
