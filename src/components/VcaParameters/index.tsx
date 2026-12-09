import { type JSX, type RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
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

export const GAIN_PORT_ID = 'gain'

/** Unity is the ceiling: a voltage-controlled amplifier attenuates, whatever its name
 * says, and louder than the source is `Channel` and `Master`'s business the way it is a
 * rack's mixer and output stage. Inversion is not its job either — that is an
 * attenuverter. */
const MIN_GAIN = 0
const MAX_GAIN = 1
const GAIN_STEP = 0.01
const DEFAULT_GAIN = 1

export const GAIN_SCALE: ControlScale = {
  min: MIN_GAIN,
  max: MAX_GAIN,
  curve: 'linear',
  step: GAIN_STEP
}

export type VcaSettings = {
  gain: number
}

export type VcaParameterJacks = {
  /** Under their port ids, for the module to register beside its own. */
  inputs: Record<string, Tone.ToneAudioNode>
  gain: ControlJack
  /** One per gain stage, between the shared jack and that stage's `gain` — what lets a
   * voice with a gain cable of its own stop hearing the shared one. */
  branches: Tone.Gain[]
  dispose: () => void
}

export function createVcaParameterJacks (gainNodes: Tone.Gain[]): VcaParameterJacks {
  const gainJack = createControlJack(GAIN_SCALE)
  const branches = gainNodes.map(gainNode => {
    const branch = new Tone.Gain(1)
    gainJack.gate.connect(branch)
    branch.connect(gainNode.gain)
    return branch
  })
  return {
    inputs: { [GAIN_PORT_ID]: gainJack.input },
    gain: gainJack,
    branches,
    dispose: () => {
      gainJack.dispose()
      branches.forEach(branch => branch.dispose())
    }
  }
}

type Options = {
  moduleId: string
  isPortDriven: (portId: string) => boolean
  gainNodesRef: RefObject<Tone.Gain[]>
  jacksRef: RefObject<VcaParameterJacks | null>
  /** Per gain stage, whether a cable of its own sets it — in which case neither the
   * shared control nor the shared jack reaches it. */
  stagesWithOwnGain: boolean[]
}

/** **What a `VCA` and a `Poly VCA` share, written once**: the gain and its jack. Called
 * after the module's own effect, so the gain stages and jacks it reaches through the refs
 * already exist. */
export function useVcaParameters ({
  moduleId,
  isPortDriven,
  gainNodesRef,
  jacksRef,
  stagesWithOwnGain
}: Options): { settings: VcaSettings, rows: JSX.Element } {
  const loaded = useLoadedModuleSettings<VcaSettings>(moduleId)
  const [gain, setGain] = useState(loaded?.gain ?? DEFAULT_GAIN)
  const [gainDisplay, setGainDisplay] = useState<ParameterDisplay>('range')
  const isGainDriven = isPortDriven(GAIN_PORT_ID)
  const drivenGain = useDrivenControlValue(moduleId, GAIN_PORT_ID, GAIN_SCALE, isGainDriven)

  // A cable and a control are the same quantity, so only one of them ever reaches a
  // stage: its own cable first, then the shared jack, then the control.
  const stagesWithOwnGainKey = stagesWithOwnGain.map(hasOwnGain => hasOwnGain ? '1' : '0').join('')
  useEffect(() => {
    const jacks = jacksRef.current
    if (jacks === null) return
    jacks.gain.gate.gain.value = isGainDriven ? 1 : 0
    gainNodesRef.current?.forEach((gainNode, stageIndex) => {
      const hasOwnGain = stagesWithOwnGainKey[stageIndex] === '1'
      const branch = jacks.branches[stageIndex]
      if (branch !== undefined) branch.gain.value = hasOwnGain ? 0 : 1
      gainNode.gain.value = hasOwnGain || isGainDriven ? 0 : gain
    })
  }, [isGainDriven, gain, stagesWithOwnGainKey])

  const rows = <ModuleRow>
    <ControlPort portId={GAIN_PORT_ID} accepts={['signal']} />
    <ModuleRowName onClicked={() => setGainDisplay(toggledParameterDisplay(gainDisplay))}>
      gain
    </ModuleRowName>
    <ParameterField
      controlScale={GAIN_SCALE}
      value={gain}
      showsPositiveSign
      display={gainDisplay}
      drivenValue={drivenGain}
      unsetSliderValue={DEFAULT_GAIN}
      onChanged={value => setGain(value ?? DEFAULT_GAIN)}
    />
  </ModuleRow>

  return { settings: { gain }, rows }
}
