import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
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

const INPUT_PORT_ID = 'input'
const TIME_PORT_ID = 'time'
const FEEDBACK_PORT_ID = 'feedback'
const MIX_PORT_ID = 'mix'

const MAX_DELAY_SECONDS = 10

/** Exponential, a millisecond to ten seconds, so the middle of the travel is a tenth of a
 * second: the short end is comb filtering and flanging, the long end is an echo. */
const TIME_SCALE: ControlScale = {
  min: 0.001,
  max: MAX_DELAY_SECONDS,
  curve: 'exponential',
  step: 0.001,
  unit: 's'
}

/** Up to unity, where each repeat is as loud as the last and the echo never dies — a
 * feedback past one would grow without end. */
const FEEDBACK_SCALE: ControlScale = {
  min: 0,
  max: 1,
  curve: 'linear',
  step: 0.01
}

/** Dry at zero, only the repeats at one. */
const MIX_SCALE: ControlScale = {
  min: 0,
  max: 1,
  curve: 'linear',
  step: 0.01
}

const DEFAULT_TIME_SECONDS = 0.25
const DEFAULT_FEEDBACK = 0.4
const DEFAULT_MIX = 0.5

type Settings = {
  timeSeconds: number
  feedback: number
  mix: number
}

/** An echo: the signal, and the signal again after `time`, fed back into itself at
 * `feedback` so each repeat is quieter than the last. Driving `time` with a cable bends
 * the pitch of what is already in the line — that is how a chorus and a flanger are made.
 *
 * **It does not break an audio loop**, although it delays: its dry path runs straight from
 * input to output, so a cable back into it closes a loop with no delay on it, which Web
 * Audio silences. A loop needs a wet-only out, which this does not have yet. */
export function DelayModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [timeSeconds, setTimeSeconds] = useState(loaded?.timeSeconds ?? DEFAULT_TIME_SECONDS)
  const [feedback, setFeedback] = useState(loaded?.feedback ?? DEFAULT_FEEDBACK)
  const [mix, setMix] = useState(loaded?.mix ?? DEFAULT_MIX)
  const [timeDisplay, setTimeDisplay] = useState<ParameterDisplay>('range')
  const [feedbackDisplay, setFeedbackDisplay] = useState<ParameterDisplay>('range')
  const [mixDisplay, setMixDisplay] = useState<ParameterDisplay>('range')
  const delayRef = useRef<Tone.FeedbackDelay | null>(null)
  const jacksRef = useRef<{ time: ControlJack, feedback: ControlJack, mix: ControlJack } | null>(null)

  const { moduleId } = frameProps
  const isTimeDriven = frameProps.isPortDriven(TIME_PORT_ID)
  const isFeedbackDriven = frameProps.isPortDriven(FEEDBACK_PORT_ID)
  const isMixDriven = frameProps.isPortDriven(MIX_PORT_ID)
  const drivenTime = useDrivenControlValue(moduleId, TIME_PORT_ID, TIME_SCALE, isTimeDriven)
  const drivenFeedback = useDrivenControlValue(moduleId, FEEDBACK_PORT_ID, FEEDBACK_SCALE, isFeedbackDriven)
  const drivenMix = useDrivenControlValue(moduleId, MIX_PORT_ID, MIX_SCALE, isMixDriven)

  useEffect(() => {
    const delay = new Tone.FeedbackDelay({
      delayTime: DEFAULT_TIME_SECONDS,
      maxDelay: MAX_DELAY_SECONDS,
      feedback: DEFAULT_FEEDBACK,
      wet: DEFAULT_MIX
    })
    const jacks = {
      time: createControlJack(TIME_SCALE),
      feedback: createControlJack(FEEDBACK_SCALE),
      mix: createControlJack(MIX_SCALE)
    }
    jacks.time.gate.connect(delay.delayTime)
    jacks.feedback.gate.connect(delay.feedback)
    jacks.mix.gate.connect(delay.wet)
    delayRef.current = delay
    jacksRef.current = jacks
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: delay },
      inputs: {
        [INPUT_PORT_ID]: delay,
        [TIME_PORT_ID]: jacks.time.input,
        [FEEDBACK_PORT_ID]: jacks.feedback.input,
        [MIX_PORT_ID]: jacks.mix.input
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      Object.values(jacks).forEach(jack => jack.dispose())
      delay.dispose()
      delayRef.current = null
      jacksRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches a
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  useEffect(() => {
    const delay = delayRef.current
    const jacks = jacksRef.current
    if (delay === null || jacks === null) return
    jacks.time.gate.gain.value = isTimeDriven ? 1 : 0
    delay.delayTime.value = isTimeDriven ? 0 : timeSeconds
    jacks.feedback.gate.gain.value = isFeedbackDriven ? 1 : 0
    delay.feedback.value = isFeedbackDriven ? 0 : feedback
    jacks.mix.gate.gain.value = isMixDriven ? 1 : 0
    delay.wet.value = isMixDriven ? 0 : mix
  }, [isTimeDriven, timeSeconds, isFeedbackDriven, feedback, isMixDriven, mix])

  useModuleSettingsReader<Settings>(moduleId, { timeSeconds, feedback, mix })

  return <SynthModule
    {...frameProps}
    title='Delay'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <ModuleRow>
      <ControlPort portId={TIME_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setTimeDisplay(toggledParameterDisplay(timeDisplay))}>
        time
      </ModuleRowName>
      <ParameterField
        controlScale={TIME_SCALE}
        value={timeSeconds}
        display={timeDisplay}
        drivenValue={drivenTime}
        unsetSliderValue={DEFAULT_TIME_SECONDS}
        onChanged={value => setTimeSeconds(value ?? DEFAULT_TIME_SECONDS)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={FEEDBACK_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setFeedbackDisplay(toggledParameterDisplay(feedbackDisplay))}>
        feedback
      </ModuleRowName>
      <ParameterField
        controlScale={FEEDBACK_SCALE}
        value={feedback}
        display={feedbackDisplay}
        drivenValue={drivenFeedback}
        unsetSliderValue={DEFAULT_FEEDBACK}
        onChanged={value => setFeedback(value ?? DEFAULT_FEEDBACK)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={MIX_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setMixDisplay(toggledParameterDisplay(mixDisplay))}>
        mix
      </ModuleRowName>
      <ParameterField
        controlScale={MIX_SCALE}
        value={mix}
        display={mixDisplay}
        drivenValue={drivenMix}
        unsetSliderValue={DEFAULT_MIX}
        onChanged={value => setMix(value ?? DEFAULT_MIX)}
      />
    </ModuleRow>
  </SynthModule>
}
