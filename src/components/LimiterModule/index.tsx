import { type JSX } from 'preact'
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
  formatReduction,
  INPUT_PORT_ID,
  THRESHOLD_FLOOR_DECIBELS,
  THRESHOLD_PORT_ID,
  THRESHOLD_SCALE,
  useGainReductionDecibels
} from '../CompressorModule/index.js'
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

/** A little under full scale, so what leaves is held clear of the ceiling with room for
 * the peaks the node lets through while it reacts. */
const DEFAULT_THRESHOLD_DECIBELS = -3

type Settings = {
  thresholdDecibels: number
}

/** A compressor with everything but the threshold decided: Tone's `Limiter` is a
 * `DynamicsCompressorNode` at a ratio of 20, reacting in three milliseconds. It is the
 * honest way to fit a signal in — it follows the peak and turns the gain down over an
 * attack and a release — where a `Clipper` flattens whatever crosses. It is not a brick
 * wall: a transient faster than its attack still gets through. */
export function LimiterModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [thresholdDecibels, setThresholdDecibels] = useState(loaded?.thresholdDecibels ?? DEFAULT_THRESHOLD_DECIBELS)
  const [thresholdDisplay, setThresholdDisplay] = useState<ParameterDisplay>('range')
  const limiterRef = useRef<Tone.Limiter | null>(null)
  const thresholdJackRef = useRef<ControlJack | null>(null)

  const { moduleId } = frameProps
  const isThresholdDriven = frameProps.isPortDriven(THRESHOLD_PORT_ID)
  const drivenThreshold = useDrivenControlValue(moduleId, THRESHOLD_PORT_ID, THRESHOLD_SCALE, isThresholdDriven)
  const reductionDecibels = useGainReductionDecibels(limiterRef)

  useEffect(() => {
    const limiter = new Tone.Limiter({ threshold: DEFAULT_THRESHOLD_DECIBELS })
    const thresholdJack = createFloorControlJack(THRESHOLD_SCALE, THRESHOLD_FLOOR_DECIBELS)
    thresholdJack.gate.connect(limiter.threshold)
    limiterRef.current = limiter
    thresholdJackRef.current = thresholdJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: limiter },
      inputs: { [INPUT_PORT_ID]: limiter, [THRESHOLD_PORT_ID]: thresholdJack.input }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      thresholdJack.dispose()
      limiter.dispose()
      limiterRef.current = null
      thresholdJackRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // threshold: the jack opens and the threshold drops to its floor, or the reverse.
  useEffect(() => {
    const limiter = limiterRef.current
    const thresholdJack = thresholdJackRef.current
    if (limiter === null || thresholdJack === null) return
    thresholdJack.gate.gain.value = isThresholdDriven ? 1 : 0
    limiter.threshold.value = isThresholdDriven ? THRESHOLD_FLOOR_DECIBELS : thresholdDecibels
  }, [isThresholdDriven, thresholdDecibels])

  useModuleSettingsReader<Settings>(moduleId, { thresholdDecibels })

  return <SynthModule
    {...frameProps}
    title='Limiter'
    outBands={[{
      ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }],
      reading: formatReduction(reductionDecibels)
    }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <ModuleRow>
      <ControlPort portId={THRESHOLD_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setThresholdDisplay(toggledParameterDisplay(thresholdDisplay))}>
        threshold
      </ModuleRowName>
      <ParameterField
        controlScale={THRESHOLD_SCALE}
        value={thresholdDecibels}
        display={thresholdDisplay}
        drivenValue={drivenThreshold}
        unsetSliderValue={DEFAULT_THRESHOLD_DECIBELS}
        onChanged={value => setThresholdDecibels(value ?? DEFAULT_THRESHOLD_DECIBELS)}
      />
    </ModuleRow>
  </SynthModule>
}
