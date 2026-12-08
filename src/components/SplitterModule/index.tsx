import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  type ModuleFrameProps,
  type ModuleOutBand,
  SynthModule
} from '../SynthModule/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('splitter-module')

const INPUT_PORT_ID = 'input'

const MIN_LEVEL = -1
const MAX_LEVEL = 1
const LEVEL_STEP = 0.01
const DEFAULT_LEVEL = 1

const LEVEL_SCALE: ControlScale = {
  min: MIN_LEVEL,
  max: MAX_LEVEL,
  curve: 'linear',
  step: LEVEL_STEP
}

function outputPortId (outputIndex: number): string {
  return `output-${outputIndex}`
}

type Settings = {
  levels: number[]
}

/** One signal to several destinations, each at its own depth. An out port already feeds
 * as many places as it likes, so a plain split would be ceremony — what earns the block
 * is **a level on every branch**: one modulation source reaching three parameters by
 * three different amounts, set here rather than through three blocks of arithmetic in
 * the way.
 *
 * The level runs to −1 as well as +1, so a branch can be inverted — a rack calls that an
 * attenuverter, and it is how one source makes a filter fall as a pitch rises.
 *
 * Its out bands carry a control, which out bands otherwise never do: an out has nothing
 * to set, except here, where what it puts out is exactly the thing being set. */
export function SplitterModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [levels, setLevels] = useState<number[]>(loaded?.levels ?? [DEFAULT_LEVEL])
  const [levelDisplay, setLevelDisplay] = useState<ParameterDisplay>('range')
  const inputGainRef = useRef<Tone.Gain | null>(null)
  const branchGainsRef = useRef<Tone.Gain[]>([])

  const cabledOutputs = levels.map((unusedLevel, outputIndex) =>
    frameProps.isOutPortCabled(outputPortId(outputIndex)))
  const requiredOutputCount = cabledOutputs.lastIndexOf(true) + 2

  useEffect(() => {
    if (requiredOutputCount === levels.length) return
    setLevels(current => requiredOutputCount > current.length
      ? [...current, ...Array.from(
        { length: requiredOutputCount - current.length },
        () => DEFAULT_LEVEL
      )]
      : current.slice(0, requiredOutputCount))
  }, [requiredOutputCount, levels.length])

  const { moduleId } = frameProps
  const outputCount = levels.length
  useEffect(() => {
    const inputGain = new Tone.Gain(1)
    const branchGains = Array.from({ length: outputCount }, () => {
      const branch = new Tone.Gain(DEFAULT_LEVEL)
      inputGain.connect(branch)
      return branch
    })
    inputGainRef.current = inputGain
    branchGainsRef.current = branchGains
    const outputs: Record<string, Tone.Gain> = {}
    branchGains.forEach((branch, outputIndex) => { outputs[outputPortId(outputIndex)] = branch })
    registerModuleAudio(moduleId, { outputs, inputs: { [INPUT_PORT_ID]: inputGain } })
    return () => {
      unregisterModuleAudio(moduleId)
      branchGains.forEach(branch => branch.dispose())
      inputGain.dispose()
      inputGainRef.current = null
      branchGainsRef.current = []
    }
  }, [moduleId, outputCount])

  useEffect(() => {
    branchGainsRef.current.forEach((branch, outputIndex) => {
      branch.gain.value = levels[outputIndex] ?? DEFAULT_LEVEL
    })
  }, [levels, outputCount])

  useModuleSettingsReader<Settings>(moduleId, { levels })

  function changeLevel (outputIndex: number, level: number): void {
    setLevels(current => current.map((candidate, candidateIndex) =>
      candidateIndex === outputIndex ? level : candidate))
  }

  const outBands: ModuleOutBand[] = levels.map((level, outputIndex) => ({
    ports: [{
      id: outputPortId(outputIndex),
      name: `out ${outputIndex + 1}`,
      signalKind: 'signal'
    }],
    reading: <ParameterField
          controlScale={LEVEL_SCALE}
      value={level}
      showsPositiveSign
      display={levelDisplay}
      unsetSliderValue={DEFAULT_LEVEL}
      onChanged={value => changeLevel(outputIndex, value ?? DEFAULT_LEVEL)}
    />
  }))

  return <SynthModule
    {...frameProps}
    title='Splitter'
    outBands={outBands}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <div className={c()}>
      <div className={c('reading')}>
        <button
          className={c('reading-name', 'toggle')}
          type='button'
          onClick={() => setLevelDisplay(toggledParameterDisplay(levelDisplay))}>
          levels
        </button>
        <span>{cabledOutputs.filter(isCabled => isCabled).length} in use</span>
      </div>
    </div>
  </SynthModule>
}
