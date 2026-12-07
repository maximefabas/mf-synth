import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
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
import { ToggleField } from '../ToggleField/index.js'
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
  OSCILLATOR_TYPE_CHOICES,
  type OscillatorTypeChoice
} from '../../synth/index.js'
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('oscillator-module')

const DEFAULT_OSCILLATOR_TYPE: OscillatorTypeChoice = 'sine'
const DEFAULT_PARTIAL_COUNT = 0
const DEFAULT_PARTIALS = '1, 0.5, 0.25'
const DEFAULT_PHASE_DEGREES = 0

const MIN_FREQUENCY_HERTZ = 1
const MAX_FREQUENCY_HERTZ = 20000
const UNSET_SLIDER_FREQUENCY_HERTZ = 440

const MIN_DETUNE_CENTS = -1200
const MAX_DETUNE_CENTS = 1200

const MIN_VOLUME_DECIBELS = -60
const MAX_VOLUME_DECIBELS = 6
const DEFAULT_VOLUME_DECIBELS = 0

type PortId = 'frequency' | 'detune'

const DEFAULT_PORT_DISPLAYS: Record<PortId, ParameterDisplay> = {
  frequency: 'range',
  detune: 'range'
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

// [WIP] `volume` is a control rather than a drivable in, and the reason is a unit
// mismatch: Tone's is a `Param<"decibels">` whose underlying AudioParam is a gain node's
// linear gain, so a cable would add linear where the control sets decibels. Amplitude
// modulation belongs on a `Gain` module, whose gain is linear on both sides.
// [WIP] Tone holds one `type` string where this holds two fields: the waveform and the
// partial count are spelled into it together ("sine4"), and `custom` reads the shape off
// `partials` instead. Composing the string belongs with building the node.
type Settings = {
  oscillatorType: OscillatorTypeChoice
  partialCount: number
  partials: string
  phaseDegrees: number
  volumeDecibels: number
  isMuted: boolean
  frequencyHertz: number | null
  detuneCents: number | null
}

export function OscillatorModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [oscillatorType, setOscillatorType] = useState(loaded?.oscillatorType ?? DEFAULT_OSCILLATOR_TYPE)
  const [partialCount, setPartialCount] = useState(loaded?.partialCount ?? DEFAULT_PARTIAL_COUNT)
  const [partials, setPartials] = useState(loaded?.partials ?? DEFAULT_PARTIALS)
  const [phaseDegrees, setPhaseDegrees] = useState(loaded?.phaseDegrees ?? DEFAULT_PHASE_DEGREES)
  const [isMuted, setIsMuted] = useState(loaded?.isMuted ?? false)
  const [frequencyHertz, setFrequencyHertz] = useState<number | null>(loaded?.frequencyHertz ?? null)
  const [detuneCents, setDetuneCents] = useState<number | null>(loaded?.detuneCents ?? null)
  const [volumeDecibels, setVolumeDecibels] = useState(loaded?.volumeDecibels ?? DEFAULT_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [portDisplays, setPortDisplays] = useState(DEFAULT_PORT_DISPLAYS)
  const oscillatorRef = useRef<Tone.Oscillator | null>(null)

  const { moduleId } = frameProps
  const numericValues = useNumericControls(moduleId, {
    partials: { min: 0, max: MAX_PARTIAL_COUNT, step: 1, apply: setPartialCount },
    phase: { min: 0, max: 360, step: 1, apply: setPhaseDegrees },
    volume: { min: MIN_VOLUME_DECIBELS, max: MAX_VOLUME_DECIBELS, step: 1, apply: setVolumeDecibels },
    type: {
      min: 0,
      max: OSCILLATOR_TYPE_CHOICES.length - 1,
      step: 1,
      apply: index => {
        const chosen = OSCILLATOR_TYPE_CHOICES[index]
        if (chosen !== undefined) setOscillatorType(chosen)
      }
    },
    mute: { min: 0, max: 1, step: 1, apply: value => setIsMuted(value >= 1) }
  })
  const drivenFrequency = useDrivenPortValue(moduleId, 'frequency', frameProps.isPortDriven('frequency'))
  const drivenDetune = useDrivenPortValue(moduleId, 'detune', frameProps.isPortDriven('detune'))

  useEffect(() => {
    const oscillator = new Tone.Oscillator({ frequency: 0, type: DEFAULT_OSCILLATOR_TYPE })
    oscillator.start()
    oscillatorRef.current = oscillator
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: oscillator },
      inputs: { frequency: oscillator.frequency, detune: oscillator.detune }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      oscillator.dispose()
      oscillatorRef.current = null
    }
  }, [moduleId])

  // An unset drivable parameter is zero, not a default nobody picked — and zero is the
  // right base under a cable, since Web Audio sums the two.
  useEffect(() => {
    const oscillator = oscillatorRef.current
    if (oscillator === null) return
    oscillator.frequency.value = frequencyHertz ?? 0
    oscillator.detune.value = detuneCents ?? 0
  }, [frequencyHertz, detuneCents])

  useEffect(() => {
    const oscillator = oscillatorRef.current
    if (oscillator === null) return
    if (oscillatorType === 'custom') oscillator.partials = parsePartials(partials)
    else oscillator.type = composeOscillatorType(oscillatorType, partialCount)
    oscillator.phase = phaseDegrees
    oscillator.volume.value = volumeDecibels
    oscillator.mute = isMuted
  }, [oscillatorType, partialCount, partials, phaseDegrees, volumeDecibels, isMuted])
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
    volumeDecibels,
    isMuted,
    frequencyHertz,
    detuneCents
  })

  return <SynthModule
    {...frameProps}
    title='Oscillator'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: 'frequency',
        name: 'frequency',
        accepts: ['signal'],
        onNameClicked: () => togglePortDisplay('frequency'),
        control: <ParameterField
          value={frequencyHertz}
          min={MIN_FREQUENCY_HERTZ}
          max={MAX_FREQUENCY_HERTZ}
          step={1}
          unit='Hz'
          scale='logarithmic'
          display={portDisplays.frequency}
          drivenValue={drivenFrequency}
          unsetSliderValue={UNSET_SLIDER_FREQUENCY_HERTZ}
          onChanged={setFrequencyHertz}
        />
      },
      {
        id: 'detune',
        name: 'detune',
        accepts: ['signal'],
        onNameClicked: () => togglePortDisplay('detune'),
        control: <ParameterField
          value={detuneCents}
          min={MIN_DETUNE_CENTS}
          max={MAX_DETUNE_CENTS}
          step={1}
          unit='cents'
          showsPositiveSign
          display={portDisplays.detune}
          drivenValue={drivenDetune}
          unsetSliderValue={0}
          onChanged={setDetuneCents}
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
          value={partialCount}
          min={0}
          max={MAX_PARTIAL_COUNT}
          step={1}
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
        <ControlPort portId='phase' accepts={['numeric']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setPhaseDisplay(toggledParameterDisplay(phaseDisplay))}>
          phase
        </button>
        <ParameterField
          value={phaseDegrees}
          min={0}
          max={360}
          step={1}
          unit='deg'
          display={phaseDisplay}
          drivenValue={numericValues.phase ?? null}
          unsetSliderValue={DEFAULT_PHASE_DEGREES}
          onChanged={value => setPhaseDegrees(value ?? DEFAULT_PHASE_DEGREES)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='volume' accepts={['numeric']} />
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setVolumeDisplay(toggledParameterDisplay(volumeDisplay))}>
          volume
        </button>
        <ParameterField
          value={volumeDecibels}
          min={MIN_VOLUME_DECIBELS}
          max={MAX_VOLUME_DECIBELS}
          step={1}
          unit='dB'
          showsPositiveSign
          display={volumeDisplay}
          drivenValue={numericValues.volume ?? null}
          unsetSliderValue={DEFAULT_VOLUME_DECIBELS}
          onChanged={value => setVolumeDecibels(value ?? DEFAULT_VOLUME_DECIBELS)}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='mute' accepts={['numeric']} />
        <span className={c('control-name')}>mute</span>
        <ToggleField
          isOn={isMuted}
          isDriven={frameProps.isPortDriven('mute')}
          onChanged={setIsMuted}
        />
      </div>
    </div>
  </SynthModule>
}
