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
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale, valueAtFullScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('vca-module')

const INPUT_PORT_ID = 'input'
const GAIN_PORT_ID = 'gain'

/** Unity is the ceiling: a voltage-controlled amplifier attenuates, whatever its name
 * says, and louder than the source is `Channel` and `Master`'s business the way it is a
 * rack's mixer and output stage. Inversion is not its job either — that is an
 * attenuverter. The wide range this once carried belonged to the scaling that now lives
 * at the destination jack. */
const MIN_GAIN = 0
const MAX_GAIN = 1
const GAIN_STEP = 0.01
const DEFAULT_GAIN = 1

const GAIN_SCALE: ControlScale = {
  min: MIN_GAIN,
  max: MAX_GAIN,
  curve: 'linear',
  step: GAIN_STEP
}

type Settings = {
  gain: number
}

/** One signal in, the same signal out, scaled between silence and unity. It is what an
 * envelope opens and closes — set the gain to 0 and let a cable do the swinging, the
 * control being what the voltage is added to rather than a limit on it.
 *
 * **Its gain is a drivable in and the units do not lie**: `Tone.Gain`'s is a
 * `Param<"gain">`, linear on both sides, so a cable adds to the control in the same
 * terms rather than through a conversion that only one of them goes through. */
export function VcaModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [gain, setGain] = useState(loaded?.gain ?? DEFAULT_GAIN)
  const [gainDisplay, setGainDisplay] = useState<ParameterDisplay>('range')
  const gainNodeRef = useRef<Tone.Gain | null>(null)
  const gainJackRef = useRef<ControlJack | null>(null)

  const { moduleId } = frameProps
  const drivenGain = useDrivenPortValue(moduleId, GAIN_PORT_ID, frameProps.isPortDriven(GAIN_PORT_ID))

  useEffect(() => {
    const gainNode = new Tone.Gain(DEFAULT_GAIN)
    const gainJack = createControlJack(GAIN_SCALE)
    gainJack.gate.connect(gainNode.gain)
    gainNodeRef.current = gainNode
    gainJackRef.current = gainJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: gainNode },
      inputs: { [INPUT_PORT_ID]: gainNode, [GAIN_PORT_ID]: gainJack.input }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      gainJack.dispose()
      gainNode.dispose()
      gainNodeRef.current = null
      gainJackRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  const isGainDriven = frameProps.isPortDriven(GAIN_PORT_ID)
  useEffect(() => {
    const gainNode = gainNodeRef.current
    const gainJack = gainJackRef.current
    if (gainNode === null || gainJack === null) return
    gainJack.gate.gain.value = isGainDriven ? 1 : 0
    gainNode.gain.value = isGainDriven ? 0 : gain
  }, [isGainDriven, gain])

  useModuleSettingsReader<Settings>(moduleId, { gain })

  return <SynthModule
    {...frameProps}
    title='VCA'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: GAIN_PORT_ID,
        name: 'gain',
        accepts: ['signal'],
        onNameClicked: () => setGainDisplay(toggledParameterDisplay(gainDisplay)),
        control: <ParameterField
          controlScale={GAIN_SCALE}
          value={gain}
          showsPositiveSign
          display={gainDisplay}
          drivenValue={drivenGain === null ? null : valueAtFullScale(GAIN_SCALE, drivenGain)}
          unsetSliderValue={DEFAULT_GAIN}
          onChanged={value => setGain(value ?? DEFAULT_GAIN)}
        />
      },
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }
    ]}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>passes</span>
        <span className={c('value')}>{`${Math.round(gain * 100)}%`}</span>
      </div>
    </div>
  </SynthModule>
}
