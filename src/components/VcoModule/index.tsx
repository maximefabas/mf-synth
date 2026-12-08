import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ControlJack,
  createControlJack,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenPortValue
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
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale, valueAtFullScale } from '../../control-scale/index.js'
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
 * and two jacks move that frequency. It carries no level and no mute — a numeric-only
 * attenuator is not something a rack VCO has, and what a signal is worth downstream is a
 * `VCA`'s business.
 *
 * **`frequency` is its one jack**, in hertz, and it is a keyboard's pitch out that lands
 * there. `coarse` and `fine` sit with the controls instead, being the tuning rather than
 * something a patch drives — whether a `VCO` wants a pitch jack of its own, to bend a
 * note a keyboard is already deciding, is not settled. */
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

  const { moduleId } = frameProps
  const numericValues = useNumericControls(moduleId, {
    partials: { min: 0, max: MAX_PARTIAL_COUNT, step: 1, apply: setPartialCount },
    phase: { min: 0, max: 360, step: 1, apply: setPhaseDegrees },
    coarse: { min: MIN_COARSE_SEMITONES, max: MAX_COARSE_SEMITONES, step: 1, apply: setCoarseSemitones },
    fine: { min: MIN_DETUNE_CENTS, max: MAX_DETUNE_CENTS, step: 1, apply: setDetuneCents },
    type: {
      min: 0,
      max: OSCILLATOR_TYPE_CHOICES.length - 1,
      step: 1,
      apply: index => {
        const chosen = OSCILLATOR_TYPE_CHOICES[index]
        if (chosen !== undefined) setOscillatorType(chosen)
      }
    }
  })
  const drivenFrequency = useDrivenPortValue(moduleId, 'frequency', frameProps.isPortDriven('frequency'))

  useEffect(() => {
    const oscillator = new Tone.Oscillator({ frequency: DEFAULT_FREQUENCY_HERTZ, type: DEFAULT_OSCILLATOR_TYPE })
    oscillator.start()
    const frequencyJack = createControlJack(OSCILLATOR_FREQUENCY_SCALE)
    frequencyJack.gate.connect(oscillator.frequency)
    oscillatorRef.current = oscillator
    frequencyJackRef.current = frequencyJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: oscillator },
      inputs: { frequency: frequencyJack.input }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      frequencyJack.dispose()
      oscillator.dispose()
      oscillatorRef.current = null
      frequencyJackRef.current = null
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

  useEffect(() => {
    const oscillator = oscillatorRef.current
    if (oscillator === null) return
    oscillator.detune.value = (coarseSemitones * CENTS_PER_SEMITONE) + (detuneCents ?? 0)
  }, [coarseSemitones, detuneCents])

  useEffect(() => {
    const oscillator = oscillatorRef.current
    if (oscillator === null) return
    if (oscillatorType === 'custom') oscillator.partials = parsePartials(partials)
    else oscillator.type = composeOscillatorType(oscillatorType, partialCount)
    oscillator.phase = phaseDegrees
  }, [oscillatorType, partialCount, partials, phaseDegrees])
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
          drivenValue={drivenFrequency === null
            ? null
            : valueAtFullScale(OSCILLATOR_FREQUENCY_SCALE, drivenFrequency)}
          unsetSliderValue={DEFAULT_FREQUENCY_HERTZ}
          onChanged={value => setFrequencyHertz(value ?? DEFAULT_FREQUENCY_HERTZ)}
        />
      }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId='type' accepts={['numeric']} />
        <span className={c('control-name')}>type</span>
        <ChoiceField
          value={oscillatorType}
          options={OSCILLATOR_TYPE_CHOICES}
          isDriven={frameProps.isPortDriven('type')}
          onChanged={chosen => { if (isOscillatorTypeChoice(chosen)) setOscillatorType(chosen) }}
        />
      </div>
      {oscillatorType !== 'custom' && <div className={c('control')}>
        <ControlPort portId='partials' accepts={['numeric']} />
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
          drivenValue={numericValues.partials ?? null}
          unsetSliderValue={DEFAULT_PARTIAL_COUNT}
          onChanged={value => setPartialCount(value ?? DEFAULT_PARTIAL_COUNT)}
        />
        <span className={c('control-hint')}>{partialCount === 0 ? 'all' : ''}</span>
      </div>}
      {oscillatorType === 'custom' && <label className={c('control')}>
        <span className={c('control-name')}>partials</span>
        <input
          className={c('control-wide-field')}
          type='text'
          value={partials}
          onInput={e => setPartials(e.currentTarget.value)}
        />
      </label>}
      <div className={c('control')}>
        <ControlPort portId='coarse' accepts={['numeric']} />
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
          drivenValue={numericValues.coarse ?? null}
          unsetSliderValue={DEFAULT_COARSE_SEMITONES}
          onChanged={value => setCoarseSemitones(value ?? DEFAULT_COARSE_SEMITONES)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='fine' accepts={['numeric']} />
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
          drivenValue={numericValues.fine ?? null}
          unsetSliderValue={0}
          onChanged={setDetuneCents}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='phase' accepts={['numeric']} />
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
          drivenValue={numericValues.phase ?? null}
          unsetSliderValue={DEFAULT_PHASE_DEGREES}
          onChanged={value => setPhaseDegrees(value ?? DEFAULT_PHASE_DEGREES)}
        />
      </div>
    </div>
  </SynthModule>
}
