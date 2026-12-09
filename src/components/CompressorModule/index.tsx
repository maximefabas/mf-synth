import { type JSX, type RefObject } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createFloorControlJack,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenControlValue
} from '../../audio/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'

export const INPUT_PORT_ID = 'input'
export const THRESHOLD_PORT_ID = 'threshold'
const RATIO_PORT_ID = 'ratio'
const KNEE_PORT_ID = 'knee'
const ATTACK_PORT_ID = 'attack'
const RELEASE_PORT_ID = 'release'

/** Where a `DynamicsCompressorNode`'s own ranges start. Tone refuses a value below them,
 * so a driven parameter is held there rather than at zero — see `createFloorControlJack`. */
export const THRESHOLD_FLOOR_DECIBELS = -100
const RATIO_FLOOR = 1
const KNEE_FLOOR_DECIBELS = 0
const TIME_FLOOR_SECONDS = 0

/** Sixty decibels down to full scale: below that a compressor is compressing silence. */
export const THRESHOLD_SCALE: ControlScale = {
  min: -60,
  max: 0,
  curve: 'linear',
  step: 1,
  unit: 'dB'
}

/** Exponential, since a ratio is heard by the factor it climbs by: 1 is no compression,
 * 4 is a mix bus, 20 is a limiter. */
const RATIO_SCALE: ControlScale = {
  min: 1,
  max: 20,
  curve: 'exponential',
  step: 0.1,
  unit: ':1'
}

/** How many decibels around the threshold the compression eases in over. */
const KNEE_SCALE: ControlScale = {
  min: 0,
  max: 40,
  curve: 'linear',
  step: 1,
  unit: 'dB'
}

const ATTACK_SCALE: ControlScale = {
  min: 0.001,
  max: 1,
  curve: 'exponential',
  step: 0.001,
  unit: 's'
}

const RELEASE_SCALE: ControlScale = {
  min: 0.01,
  max: 1,
  curve: 'exponential',
  step: 0.01,
  unit: 's'
}

const DEFAULT_THRESHOLD_DECIBELS = -24
const DEFAULT_RATIO = 4
const DEFAULT_KNEE_DECIBELS = 30
const DEFAULT_ATTACK_SECONDS = 0.003
const DEFAULT_RELEASE_SECONDS = 0.25

/** What the native node is taking off, read once a frame — Web Audio says nothing when
 * it changes — and rounded to the tenth the reading shows, so a steady signal costs no
 * render. */
export function useGainReductionDecibels (nodeRef: RefObject<{ reduction: number } | null>): number {
  const [reductionDecibels, setReductionDecibels] = useState(0)
  useEffect(() => {
    let frameRequest = requestAnimationFrame(function read (): void {
      const node = nodeRef.current
      if (node !== null) setReductionDecibels(Math.round(node.reduction * 10) / 10)
      frameRequest = requestAnimationFrame(read)
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [])
  return reductionDecibels
}

export function formatReduction (reductionDecibels: number): string {
  return `reduction ${reductionDecibels.toFixed(1)} dB`
}

type Settings = {
  thresholdDecibels: number
  ratio: number
  kneeDecibels: number
  attackSeconds: number
  releaseSeconds: number
}

type ParameterKey = 'threshold' | 'ratio' | 'knee' | 'attack' | 'release'

/** A `DynamicsCompressorNode`: what passes `threshold` is brought down by `ratio`, eased
 * in over `knee`, reacting in `attack` and letting go in `release`. Every one of the five
 * is a native `Param`, so every jack is a curve; the node reads them once per block of
 * 128 samples rather than per sample, which no one hears. **None of them reaches zero**,
 * so a driven one is held at its node's floor and the curve carries the rest. */
export function CompressorModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [thresholdDecibels, setThresholdDecibels] = useState(loaded?.thresholdDecibels ?? DEFAULT_THRESHOLD_DECIBELS)
  const [ratio, setRatio] = useState(loaded?.ratio ?? DEFAULT_RATIO)
  const [kneeDecibels, setKneeDecibels] = useState(loaded?.kneeDecibels ?? DEFAULT_KNEE_DECIBELS)
  const [attackSeconds, setAttackSeconds] = useState(loaded?.attackSeconds ?? DEFAULT_ATTACK_SECONDS)
  const [releaseSeconds, setReleaseSeconds] = useState(loaded?.releaseSeconds ?? DEFAULT_RELEASE_SECONDS)
  const [displays, setDisplays] = useState<Record<ParameterKey, ParameterDisplay>>({
    threshold: 'range',
    ratio: 'range',
    knee: 'range',
    attack: 'range',
    release: 'range'
  })
  const compressorRef = useRef<Tone.Compressor | null>(null)
  const jacksRef = useRef<Record<ParameterKey, ControlJack> | null>(null)

  const { moduleId } = frameProps
  const isThresholdDriven = frameProps.isPortDriven(THRESHOLD_PORT_ID)
  const isRatioDriven = frameProps.isPortDriven(RATIO_PORT_ID)
  const isKneeDriven = frameProps.isPortDriven(KNEE_PORT_ID)
  const isAttackDriven = frameProps.isPortDriven(ATTACK_PORT_ID)
  const isReleaseDriven = frameProps.isPortDriven(RELEASE_PORT_ID)
  const drivenThreshold = useDrivenControlValue(moduleId, THRESHOLD_PORT_ID, THRESHOLD_SCALE, isThresholdDriven)
  const drivenRatio = useDrivenControlValue(moduleId, RATIO_PORT_ID, RATIO_SCALE, isRatioDriven)
  const drivenKnee = useDrivenControlValue(moduleId, KNEE_PORT_ID, KNEE_SCALE, isKneeDriven)
  const drivenAttack = useDrivenControlValue(moduleId, ATTACK_PORT_ID, ATTACK_SCALE, isAttackDriven)
  const drivenRelease = useDrivenControlValue(moduleId, RELEASE_PORT_ID, RELEASE_SCALE, isReleaseDriven)
  const reductionDecibels = useGainReductionDecibels(compressorRef)

  useEffect(() => {
    const compressor = new Tone.Compressor({
      threshold: DEFAULT_THRESHOLD_DECIBELS,
      ratio: DEFAULT_RATIO,
      knee: DEFAULT_KNEE_DECIBELS,
      attack: DEFAULT_ATTACK_SECONDS,
      release: DEFAULT_RELEASE_SECONDS
    })
    const jacks: Record<ParameterKey, ControlJack> = {
      threshold: createFloorControlJack(THRESHOLD_SCALE, THRESHOLD_FLOOR_DECIBELS),
      ratio: createFloorControlJack(RATIO_SCALE, RATIO_FLOOR),
      knee: createFloorControlJack(KNEE_SCALE, KNEE_FLOOR_DECIBELS),
      attack: createFloorControlJack(ATTACK_SCALE, TIME_FLOOR_SECONDS),
      release: createFloorControlJack(RELEASE_SCALE, TIME_FLOOR_SECONDS)
    }
    jacks.threshold.gate.connect(compressor.threshold)
    jacks.ratio.gate.connect(compressor.ratio)
    jacks.knee.gate.connect(compressor.knee)
    jacks.attack.gate.connect(compressor.attack)
    jacks.release.gate.connect(compressor.release)
    compressorRef.current = compressor
    jacksRef.current = jacks
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: compressor },
      inputs: {
        [INPUT_PORT_ID]: compressor,
        [THRESHOLD_PORT_ID]: jacks.threshold.input,
        [RATIO_PORT_ID]: jacks.ratio.input,
        [KNEE_PORT_ID]: jacks.knee.input,
        [ATTACK_PORT_ID]: jacks.attack.input,
        [RELEASE_PORT_ID]: jacks.release.input
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      Object.values(jacks).forEach(jack => jack.dispose())
      compressor.dispose()
      compressorRef.current = null
      jacksRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches a
  // parameter: the jack opens and the parameter drops to its floor, or the reverse.
  useEffect(() => {
    const compressor = compressorRef.current
    const jacks = jacksRef.current
    if (compressor === null || jacks === null) return
    jacks.threshold.gate.gain.value = isThresholdDriven ? 1 : 0
    compressor.threshold.value = isThresholdDriven ? THRESHOLD_FLOOR_DECIBELS : thresholdDecibels
    jacks.ratio.gate.gain.value = isRatioDriven ? 1 : 0
    compressor.ratio.value = isRatioDriven ? RATIO_FLOOR : ratio
    jacks.knee.gate.gain.value = isKneeDriven ? 1 : 0
    compressor.knee.value = isKneeDriven ? KNEE_FLOOR_DECIBELS : kneeDecibels
    jacks.attack.gate.gain.value = isAttackDriven ? 1 : 0
    compressor.attack.value = isAttackDriven ? TIME_FLOOR_SECONDS : attackSeconds
    jacks.release.gate.gain.value = isReleaseDriven ? 1 : 0
    compressor.release.value = isReleaseDriven ? TIME_FLOOR_SECONDS : releaseSeconds
  }, [
    isThresholdDriven,
    thresholdDecibels,
    isRatioDriven,
    ratio,
    isKneeDriven,
    kneeDecibels,
    isAttackDriven,
    attackSeconds,
    isReleaseDriven,
    releaseSeconds
  ])

  useModuleSettingsReader<Settings>(moduleId, {
    thresholdDecibels,
    ratio,
    kneeDecibels,
    attackSeconds,
    releaseSeconds
  })

  function toggleDisplay (parameterKey: ParameterKey): void {
    setDisplays(current => ({ ...current, [parameterKey]: toggledParameterDisplay(current[parameterKey]) }))
  }

  return <SynthModule
    {...frameProps}
    title='Compressor'
    outBands={[{
      ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }],
      reading: formatReduction(reductionDecibels)
    }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <ModuleRow>
      <ControlPort portId={THRESHOLD_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => toggleDisplay('threshold')}>threshold</ModuleRowName>
      <ParameterField
        controlScale={THRESHOLD_SCALE}
        value={thresholdDecibels}
        display={displays.threshold}
        drivenValue={drivenThreshold}
        unsetSliderValue={DEFAULT_THRESHOLD_DECIBELS}
        onChanged={value => setThresholdDecibels(value ?? DEFAULT_THRESHOLD_DECIBELS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={RATIO_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => toggleDisplay('ratio')}>ratio</ModuleRowName>
      <ParameterField
        controlScale={RATIO_SCALE}
        value={ratio}
        display={displays.ratio}
        drivenValue={drivenRatio}
        unsetSliderValue={DEFAULT_RATIO}
        onChanged={value => setRatio(value ?? DEFAULT_RATIO)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={KNEE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => toggleDisplay('knee')}>knee</ModuleRowName>
      <ParameterField
        controlScale={KNEE_SCALE}
        value={kneeDecibels}
        display={displays.knee}
        drivenValue={drivenKnee}
        unsetSliderValue={DEFAULT_KNEE_DECIBELS}
        onChanged={value => setKneeDecibels(value ?? DEFAULT_KNEE_DECIBELS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={ATTACK_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => toggleDisplay('attack')}>attack</ModuleRowName>
      <ParameterField
        controlScale={ATTACK_SCALE}
        value={attackSeconds}
        display={displays.attack}
        drivenValue={drivenAttack}
        unsetSliderValue={DEFAULT_ATTACK_SECONDS}
        onChanged={value => setAttackSeconds(value ?? DEFAULT_ATTACK_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={RELEASE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => toggleDisplay('release')}>release</ModuleRowName>
      <ParameterField
        controlScale={RELEASE_SCALE}
        value={releaseSeconds}
        display={displays.release}
        drivenValue={drivenRelease}
        unsetSliderValue={DEFAULT_RELEASE_SECONDS}
        onChanged={value => setReleaseSeconds(value ?? DEFAULT_RELEASE_SECONDS)}
      />
    </ModuleRow>
  </SynthModule>
}
