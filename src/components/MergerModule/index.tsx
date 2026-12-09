import { Fragment, type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import { clippingCurve } from '../../clipping/index.js'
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

const MIN_LEVEL = 0
const MAX_LEVEL = 1
const DEFAULT_LEVEL = 1
const LEVEL_STEP = 0.01

const LEVEL_SCALE: ControlScale = {
  min: MIN_LEVEL,
  max: MAX_LEVEL,
  curve: 'linear',
  step: LEVEL_STEP
}

function inputPortId (inputIndex: number): string {
  return `input-${inputIndex}`
}

type Settings = {
  levels: number[]
}

/** One jack takes one cable, here as on a rack, so summing is a module rather than a
 * property of a port. The block carries **one free input past the last one in use**: a
 * cable landing on the last free input grows another, and cutting one takes back the
 * free inputs behind it. A gap left in the middle stays a gap, so that cutting a cable
 * never shifts the ones below it onto other bands.
 *
 * **Each input carries its own level, and the sum clips at full scale.** That is the
 * active mixer: unity per channel, a knob to set it by, and the rail as the backstop —
 * two full-scale sources would otherwise reach ±2 with every control untouched. The
 * level is a control rather than a jack because a voltage-controlled level is a `VCA`,
 * which is its own block and belongs before this one.
 *
 * **An input and its level are two things**, unlike a parameter and its jack: the cable
 * brings the signal and the level scales it, so the level stays a live control under a
 * cable. Each input is a row with its jack, and its level is the row beneath it. */
export function MergerModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [inputCount, setInputCount] = useState(1)
  const [levels, setLevels] = useState<number[]>(loaded?.levels ?? [])
  const [levelDisplay, setLevelDisplay] = useState<ParameterDisplay>('range')
  const inputGainsRef = useRef<Tone.Gain[]>([])
  const sumRef = useRef<Tone.Gain | null>(null)
  const shaperRef = useRef<Tone.WaveShaper | null>(null)

  const { moduleId } = frameProps
  useEffect(() => {
    const sum = new Tone.Gain(1)
    const shaper = new Tone.WaveShaper({ mapping: clippingCurve('hard') })
    sum.connect(shaper)
    sumRef.current = sum
    shaperRef.current = shaper
    return () => {
      unregisterModuleAudio(moduleId)
      inputGainsRef.current.forEach(gain => gain.dispose())
      inputGainsRef.current = []
      sum.dispose()
      shaper.dispose()
      sumRef.current = null
      shaperRef.current = null
    }
  }, [moduleId])

  const drivenInputs = Array.from(
    { length: inputCount },
    (unusedValue, inputIndex) => frameProps.isPortDriven(inputPortId(inputIndex))
  )
  const requiredInputCount = drivenInputs.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredInputCount !== inputCount) setInputCount(requiredInputCount)
  }, [requiredInputCount, inputCount])

  // An input is a gain of its own now rather than the summing node itself, so that each
  // one carries a level — what sums is still Web Audio, one node downstream.
  useEffect(() => {
    const sum = sumRef.current
    const shaper = shaperRef.current
    if (sum === null || shaper === null) return
    const inputGains = inputGainsRef.current
    while (inputGains.length < inputCount) {
      const inputGain = new Tone.Gain(DEFAULT_LEVEL)
      inputGain.connect(sum)
      inputGains.push(inputGain)
    }
    while (inputGains.length > inputCount) {
      const surplus = inputGains.pop()
      if (surplus !== undefined) surplus.dispose()
    }
    const inputs: Record<string, Tone.Gain> = {}
    inputGains.forEach((inputGain, inputIndex) => { inputs[inputPortId(inputIndex)] = inputGain })
    registerModuleAudio(moduleId, { outputs: { [OUTPUT_PORT_ID]: shaper }, inputs })
  }, [moduleId, inputCount])

  useEffect(() => {
    inputGainsRef.current.forEach((inputGain, inputIndex) => {
      inputGain.gain.value = levels[inputIndex] ?? DEFAULT_LEVEL
    })
  }, [levels, inputCount])

  function setLevelAt (inputIndex: number, level: number): void {
    setLevels(current => {
      const next = Array.from(
        { length: Math.max(current.length, inputIndex + 1) },
        (unusedValue, index) => current[index] ?? DEFAULT_LEVEL
      )
      next[inputIndex] = level
      return next
    })
  }

  useModuleSettingsReader<Settings>(moduleId, { levels })

  return <SynthModule
    {...frameProps}
    title='Merger'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[]}>
    {drivenInputs.map((unusedValue, inputIndex) => <Fragment key={inputPortId(inputIndex)}>
      <ModuleRow>
        <ControlPort portId={inputPortId(inputIndex)} accepts={['signal']} />
        <ModuleRowName>{`input ${inputIndex + 1}`}</ModuleRowName>
      </ModuleRow>
      <ModuleRow>
        <ModuleRowName onClicked={() => setLevelDisplay(toggledParameterDisplay(levelDisplay))}>
          level
        </ModuleRowName>
        <ParameterField
          controlScale={LEVEL_SCALE}
          value={levels[inputIndex] ?? DEFAULT_LEVEL}
          display={levelDisplay}
          unsetSliderValue={DEFAULT_LEVEL}
          onChanged={level => setLevelAt(inputIndex, level ?? DEFAULT_LEVEL)}
        />
      </ModuleRow>
    </Fragment>)}
  </SynthModule>
}
