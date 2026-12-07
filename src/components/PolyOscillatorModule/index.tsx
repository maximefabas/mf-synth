import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import type { ToneOscillatorType } from 'tone'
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
import {
  type ModuleFrameProps,
  type ModuleInPort,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import {
  isOscillatorTypeChoice,
  MAX_PARTIAL_COUNT,
  OSCILLATOR_TYPE_CHOICES,
  type OscillatorTypeChoice,
  OUTPUT_PORT_ID,
  OUTPUT_PORT_NAME
} from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('poly-oscillator-module')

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

function voiceFrequencyPortId (voiceIndex: number): string {
  return `frequency-${voiceIndex}`
}

function voiceOutputPortId (voiceIndex: number): string {
  return `voice-${voiceIndex}`
}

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

type Settings = {
  oscillatorType: OscillatorTypeChoice
  partialCount: number
  partials: string
  phaseDegrees: number
  volumeDecibels: number
  detuneCents: number | null
  isMuted: boolean
}

/** One set of controls, several oscillators. Every voice is the same waveform, the same
 * partials, the same phase and the same detune — only its frequency differs — which is
 * the whole point: a chord is one instrument played several times over, not several
 * instruments that happen to agree.
 *
 * **Both kinds of out earn their place.** `output` is the voices summed, for the common
 * case where a chord goes to one channel; the per-voice outs are what a voice needs the
 * day it has its own envelope and gain. Nothing stops a patch using some of each.
 *
 * A frequency in grows the way a merger's inputs do: one free past the last in use. */
export function PolyOscillatorModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [oscillatorType, setOscillatorType] = useState(loaded?.oscillatorType ?? DEFAULT_OSCILLATOR_TYPE)
  const [partialCount, setPartialCount] = useState(loaded?.partialCount ?? DEFAULT_PARTIAL_COUNT)
  const [partialCountDisplay, setPartialCountDisplay] = useState<ParameterDisplay>('range')
  const [partials, setPartials] = useState(loaded?.partials ?? DEFAULT_PARTIALS)
  const [phaseDegrees, setPhaseDegrees] = useState(loaded?.phaseDegrees ?? DEFAULT_PHASE_DEGREES)
  const [phaseDisplay, setPhaseDisplay] = useState<ParameterDisplay>('range')
  const [volumeDecibels, setVolumeDecibels] = useState(loaded?.volumeDecibels ?? DEFAULT_VOLUME_DECIBELS)
  const [volumeDisplay, setVolumeDisplay] = useState<ParameterDisplay>('range')
  const [detuneCents, setDetuneCents] = useState<number | null>(loaded?.detuneCents ?? null)
  const [detuneDisplay, setDetuneDisplay] = useState<ParameterDisplay>('range')
  const [isMuted, setIsMuted] = useState(loaded?.isMuted ?? false)
  const [voiceCount, setVoiceCount] = useState(1)

  const oscillatorsRef = useRef<Tone.Oscillator[]>([])
  const { moduleId } = frameProps

  const drivenFrequencies = Array.from(
    { length: voiceCount },
    (unusedValue, voiceIndex) => frameProps.isPortDriven(voiceFrequencyPortId(voiceIndex))
  )
  const requiredVoiceCount = drivenFrequencies.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredVoiceCount !== voiceCount) setVoiceCount(requiredVoiceCount)
  }, [requiredVoiceCount, voiceCount])

  useEffect(() => {
    const summingGain = new Tone.Gain(1)
    const oscillators = Array.from({ length: voiceCount }, () => {
      const oscillator = new Tone.Oscillator({ frequency: 0, type: DEFAULT_OSCILLATOR_TYPE })
      oscillator.connect(summingGain)
      oscillator.start()
      return oscillator
    })
    oscillatorsRef.current = oscillators
    const outputs: Record<string, Tone.ToneAudioNode> = { [OUTPUT_PORT_ID]: summingGain }
    const inputs: Record<string, Tone.Signal<'frequency'>> = {}
    oscillators.forEach((oscillator, voiceIndex) => {
      outputs[voiceOutputPortId(voiceIndex)] = oscillator
      inputs[voiceFrequencyPortId(voiceIndex)] = oscillator.frequency
    })
    registerModuleAudio(moduleId, { outputs, inputs })
    return () => {
      unregisterModuleAudio(moduleId)
      oscillators.forEach(oscillator => oscillator.dispose())
      summingGain.dispose()
      oscillatorsRef.current = []
    }
  }, [moduleId, voiceCount])

  useEffect(() => {
    oscillatorsRef.current.forEach(oscillator => {
      if (oscillatorType === 'custom') oscillator.partials = parsePartials(partials)
      else oscillator.type = composeOscillatorType(oscillatorType, partialCount)
      oscillator.phase = phaseDegrees
      oscillator.detune.value = detuneCents ?? 0
      oscillator.volume.value = volumeDecibels
      oscillator.mute = isMuted
    })
  }, [oscillatorType, partialCount, partials, phaseDegrees, detuneCents, volumeDecibels, isMuted, voiceCount])

  useModuleSettingsReader<Settings>(moduleId, {
    oscillatorType,
    partialCount,
    partials,
    phaseDegrees,
    volumeDecibels,
    detuneCents,
    isMuted
  })

  const outBands: ModuleOutBand[] = [
    { ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] },
    ...drivenFrequencies.map((unusedValue, voiceIndex) => ({
      ports: [{
        id: voiceOutputPortId(voiceIndex),
        name: `voice ${voiceIndex + 1}`,
        signalKind: 'signal' as const
      }]
    }))
  ]

  const inPorts: ModuleInPort[] = drivenFrequencies.map((unusedValue, voiceIndex) => ({
    id: voiceFrequencyPortId(voiceIndex),
    name: `frequency ${voiceIndex + 1}`,
    accepts: ['signal']
  }))

  return <SynthModule
    {...frameProps}
    title='Poly oscillator'
    outBands={outBands}
    inPorts={inPorts}>
    <div className={c()}>
      <label className={c('control')}>
        <span className={c('control-name')}>type</span>
        <select
          value={oscillatorType}
          onChange={e => {
            const chosen = e.currentTarget.value
            if (isOscillatorTypeChoice(chosen)) setOscillatorType(chosen)
          }}>
          {OSCILLATOR_TYPE_CHOICES.map(candidateType => <option
            key={candidateType}
            value={candidateType}>
            {candidateType}
          </option>)}
        </select>
      </label>
      {oscillatorType !== 'custom' && <div className={c('control')}>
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
          unsetSliderValue={DEFAULT_PHASE_DEGREES}
          onChanged={value => setPhaseDegrees(value ?? DEFAULT_PHASE_DEGREES)}
        />
      </div>
      <div className={c('control')}>
        <button
          className={c('control-name', 'toggle')}
          type='button'
          onClick={() => setDetuneDisplay(toggledParameterDisplay(detuneDisplay))}>
          detune
        </button>
        <ParameterField
          value={detuneCents}
          min={MIN_DETUNE_CENTS}
          max={MAX_DETUNE_CENTS}
          step={1}
          unit='cents'
          showsPositiveSign
          display={detuneDisplay}
          unsetSliderValue={0}
          onChanged={setDetuneCents}
        />
      </div>
      <div className={c('control')}>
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
          unsetSliderValue={DEFAULT_VOLUME_DECIBELS}
          onChanged={value => setVolumeDecibels(value ?? DEFAULT_VOLUME_DECIBELS)}
        />
      </div>
      <label className={c('control')}>
        <span className={c('control-name')}>mute</span>
        <input
          type='checkbox'
          checked={isMuted}
          onInput={e => setIsMuted(e.currentTarget.checked)}
        />
      </label>
      <div className={c('control')}>
        <span className={c('control-name')}>voices</span>
        <span>{drivenFrequencies.filter(isDriven => isDriven).length}</span>
      </div>
    </div>
  </SynthModule>
}
