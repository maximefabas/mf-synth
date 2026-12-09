import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ControlJack,
  createControlJack,
  createSampledControlJack,
  registerModuleAudio,
  type SampledControlJack,
  unregisterModuleAudio,
  useDrivenChoice,
  useDrivenControlValue
} from '../../audio/index.js'
import {
  CLIPPING_CURVE_KINDS,
  type ClippingCurveKind,
  clippingCurve,
  isClippingCurveKind,
  isOversampling,
  OVERSAMPLINGS
} from '../../clipping/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('clipper-module')

const INPUT_PORT_ID = 'input'
const DRIVE_PORT_ID = 'drive'
const CURVE_PORT_ID = 'curve'
const OVERSAMPLING_PORT_ID = 'oversampling'

/** Unity and upward: pushing a signal into the ceiling is where the harmonics come from,
 * so the drive stage is the one place a block is allowed past full scale — the shaper
 * after it is what brings the output back under. Attenuating is a `VCA`'s job. */
const MIN_DRIVE = 1
const MAX_DRIVE = 100
const DEFAULT_DRIVE = 1

/** Exponential, as a drive knob is: the first doubling has to cost as much travel as the
 * last one. */
const DRIVE_SCALE: ControlScale = {
  min: MIN_DRIVE,
  max: MAX_DRIVE,
  curve: 'exponential',
  step: 0.1
}

const DEFAULT_CURVE_KIND: ClippingCurveKind = 'hard'
const DEFAULT_OVERSAMPLING: OverSampleType = 'none'

type Settings = {
  drive: number
  curveKind: ClippingCurveKind
  oversampling: OverSampleType
}

/** The ceiling, as a block. A rail is what it models: an output stage driven past its
 * supply flattens, and that flattening is the whole of the sound. `Merger` and
 * `Numeric -> CV` call the same curve with no drive, where this one puts it under
 * controls. */
export function ClipperModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [drive, setDrive] = useState(loaded?.drive ?? DEFAULT_DRIVE)
  const [curveKind, setCurveKind] = useState(loaded?.curveKind ?? DEFAULT_CURVE_KIND)
  const [oversampling, setOversampling] = useState(loaded?.oversampling ?? DEFAULT_OVERSAMPLING)
  const [driveDisplay, setDriveDisplay] = useState<ParameterDisplay>('range')
  const driveNodeRef = useRef<Tone.Gain | null>(null)
  const shaperRef = useRef<Tone.WaveShaper | null>(null)
  const driveJackRef = useRef<ControlJack | null>(null)
  const curveJackRef = useRef<SampledControlJack | null>(null)
  const oversamplingJackRef = useRef<SampledControlJack | null>(null)

  const { moduleId } = frameProps
  const drivenDrive = useDrivenControlValue(
    moduleId,
    DRIVE_PORT_ID,
    DRIVE_SCALE,
    frameProps.isPortDriven(DRIVE_PORT_ID)
  )
  const drivenCurveKind = useDrivenChoice(
    moduleId,
    CURVE_PORT_ID,
    CLIPPING_CURVE_KINDS,
    frameProps.isPortDriven(CURVE_PORT_ID)
  )
  const drivenOversampling = useDrivenChoice(
    moduleId,
    OVERSAMPLING_PORT_ID,
    OVERSAMPLINGS,
    frameProps.isPortDriven(OVERSAMPLING_PORT_ID)
  )

  // `curve` is read off the options as `mapping`: Tone's constructor applies that one and
  // leaves the identically named option alone.
  useEffect(() => {
    const driveNode = new Tone.Gain(DEFAULT_DRIVE)
    const shaper = new Tone.WaveShaper({ mapping: clippingCurve(DEFAULT_CURVE_KIND) })
    driveNode.connect(shaper)
    const driveJack = createControlJack(DRIVE_SCALE)
    driveJack.gate.connect(driveNode.gain)
    const curveJack = createSampledControlJack()
    const oversamplingJack = createSampledControlJack()
    driveNodeRef.current = driveNode
    shaperRef.current = shaper
    driveJackRef.current = driveJack
    curveJackRef.current = curveJack
    oversamplingJackRef.current = oversamplingJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: shaper },
      inputs: {
        [INPUT_PORT_ID]: driveNode,
        [DRIVE_PORT_ID]: driveJack.input,
        [CURVE_PORT_ID]: curveJack.input,
        [OVERSAMPLING_PORT_ID]: oversamplingJack.input
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      driveJack.dispose()
      curveJack.dispose()
      oversamplingJack.dispose()
      driveNode.dispose()
      shaper.dispose()
      driveNodeRef.current = null
      shaperRef.current = null
      driveJackRef.current = null
      curveJackRef.current = null
      oversamplingJackRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  const isDriveDriven = frameProps.isPortDriven(DRIVE_PORT_ID)
  useEffect(() => {
    const driveNode = driveNodeRef.current
    const driveJack = driveJackRef.current
    if (driveNode === null || driveJack === null) return
    driveJack.gate.gain.value = isDriveDriven ? 1 : 0
    driveNode.gain.value = isDriveDriven ? 0 : drive
  }, [isDriveDriven, drive])

  const curveKindInUse = drivenCurveKind ?? curveKind
  const oversamplingInUse = drivenOversampling ?? oversampling
  useEffect(() => {
    const shaper = shaperRef.current
    if (shaper === null) return
    shaper.curve = clippingCurve(curveKindInUse)
    shaper.oversample = oversamplingInUse
  }, [curveKindInUse, oversamplingInUse])

  useModuleSettingsReader<Settings>(moduleId, { drive, curveKind, oversampling })

  return <SynthModule
    {...frameProps}
    title='Clipper'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[
      {
        id: DRIVE_PORT_ID,
        name: 'drive',
        accepts: ['signal'],
        onNameClicked: () => setDriveDisplay(toggledParameterDisplay(driveDisplay)),
        control: <ParameterField
          controlScale={DRIVE_SCALE}
          value={drive}
          display={driveDisplay}
          drivenValue={drivenDrive}
          unsetSliderValue={DEFAULT_DRIVE}
          onChanged={value => setDrive(value ?? DEFAULT_DRIVE)}
        />
      },
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId={CURVE_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>curve</span>
        <ChoiceField
          value={curveKind}
          options={CLIPPING_CURVE_KINDS}
          isDriven={frameProps.isPortDriven(CURVE_PORT_ID)}
          drivenValue={drivenCurveKind}
          onChanged={chosen => { if (isClippingCurveKind(chosen)) setCurveKind(chosen) }}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId={OVERSAMPLING_PORT_ID} accepts={['signal']} />
        <span className={c('control-name')}>oversampling</span>
        <ChoiceField
          value={oversampling}
          options={OVERSAMPLINGS}
          isDriven={frameProps.isPortDriven(OVERSAMPLING_PORT_ID)}
          drivenValue={drivenOversampling}
          onChanged={chosen => { if (isOversampling(chosen)) setOversampling(chosen) }}
        />
      </div>
    </div>
  </SynthModule>
}
