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
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import './styles.css'

const c = clss('amplifier-module')

const INPUT_PORT_ID = 'input'
const GAIN_PORT_ID = 'gain'

/** Wide, and deliberately so. A source here swings ±1 where a parameter is counted in
 * cents, hertz or decibels — hundreds or thousands of them — so getting a signal to
 * reach a parameter at all means multiplying it by a lot. A rack never needs this: its
 * voltages are already calibrated to its jacks, and ours are not. */
const MIN_GAIN = -20000
const MAX_GAIN = 20000
const GAIN_STEP = 0.01
const DEFAULT_GAIN = 1

type Settings = {
  gain: number
}

/** One signal in, the same signal out, multiplied. It is two things at once and they are
 * the same thing: the scaler that lets a ±1 source reach a parameter counted in cents,
 * and the voltage-controlled amplifier an envelope opens and closes — set the gain to 0
 * and let a cable do the swinging.
 *
 * **Its gain is a drivable in and the units do not lie**: `Tone.Gain`'s is a
 * `Param<"gain">`, linear on both sides, so a cable adds to the control in the same
 * terms rather than through a conversion that only one of them goes through. */
export function AmplifierModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [gain, setGain] = useState(loaded?.gain ?? DEFAULT_GAIN)
  // A number by default: the useful settings are 1200 and 0.5 rather than anything a
  // slider across forty thousand could land on.
  const [gainDisplay, setGainDisplay] = useState<ParameterDisplay>('number')
  const gainNodeRef = useRef<Tone.Gain | null>(null)

  const { moduleId } = frameProps
  const drivenGain = useDrivenPortValue(moduleId, GAIN_PORT_ID, frameProps.isPortDriven(GAIN_PORT_ID))

  useEffect(() => {
    const gainNode = new Tone.Gain(DEFAULT_GAIN)
    gainNodeRef.current = gainNode
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: gainNode },
      inputs: { [INPUT_PORT_ID]: gainNode, [GAIN_PORT_ID]: gainNode.gain }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      gainNode.dispose()
      gainNodeRef.current = null
    }
  }, [moduleId])

  useEffect(() => {
    const gainNode = gainNodeRef.current
    if (gainNode === null) return
    gainNode.gain.value = gain
  }, [gain])

  useModuleSettingsReader<Settings>(moduleId, { gain })

  return <SynthModule
    {...frameProps}
    title='Amplifier'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: GAIN_PORT_ID,
        name: 'gain',
        accepts: ['signal'],
        onNameClicked: () => setGainDisplay(toggledParameterDisplay(gainDisplay)),
        control: <ParameterField
          value={gain}
          min={MIN_GAIN}
          max={MAX_GAIN}
          step={GAIN_STEP}
          showsPositiveSign
          display={gainDisplay}
          drivenValue={drivenGain}
          unsetSliderValue={DEFAULT_GAIN}
          onChanged={value => setGain(value ?? DEFAULT_GAIN)}
        />
      },
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }
    ]}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>multiplies</span>
        <span className={c('value')}>{`by ${gain}`}</span>
      </div>
    </div>
  </SynthModule>
}
