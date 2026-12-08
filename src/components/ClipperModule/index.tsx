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
import { useNumericControls } from '../../numeric/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { type ControlScale, valueAtFullScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('clipper-module')

const INPUT_PORT_ID = 'input'
const DRIVE_PORT_ID = 'drive'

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

  const { moduleId } = frameProps
  const drivenDrive = useDrivenPortValue(moduleId, DRIVE_PORT_ID, frameProps.isPortDriven(DRIVE_PORT_ID))
  useNumericControls(moduleId, {
    curve: {
      min: 0,
      max: CLIPPING_CURVE_KINDS.length - 1,
      step: 1,
      apply: index => {
        const chosen = CLIPPING_CURVE_KINDS[index]
        if (chosen !== undefined) setCurveKind(chosen)
      }
    },
    oversampling: {
      min: 0,
      max: OVERSAMPLINGS.length - 1,
      step: 1,
      apply: index => {
        const chosen = OVERSAMPLINGS[index]
        if (chosen !== undefined) setOversampling(chosen)
      }
    }
  })

  // `curve` is read off the options as `mapping`: Tone's constructor applies that one and
  // leaves the identically named option alone.
  useEffect(() => {
    const driveNode = new Tone.Gain(DEFAULT_DRIVE)
    const shaper = new Tone.WaveShaper({ mapping: clippingCurve(DEFAULT_CURVE_KIND) })
    driveNode.connect(shaper)
    const driveJack = createControlJack(DRIVE_SCALE)
    driveJack.gate.connect(driveNode.gain)
    driveNodeRef.current = driveNode
    shaperRef.current = shaper
    driveJackRef.current = driveJack
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: shaper },
      inputs: { [INPUT_PORT_ID]: driveNode, [DRIVE_PORT_ID]: driveJack.input }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      driveJack.dispose()
      driveNode.dispose()
      shaper.dispose()
      driveNodeRef.current = null
      shaperRef.current = null
      driveJackRef.current = null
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

  useEffect(() => {
    const shaper = shaperRef.current
    if (shaper === null) return
    shaper.curve = clippingCurve(curveKind)
    shaper.oversample = oversampling
  }, [curveKind, oversampling])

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
          drivenValue={drivenDrive === null ? null : valueAtFullScale(DRIVE_SCALE, drivenDrive)}
          unsetSliderValue={DEFAULT_DRIVE}
          onChanged={value => setDrive(value ?? DEFAULT_DRIVE)}
        />
      },
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }
    ]}>
    <div className={c()}>
      <div className={c('control')}>
        <ControlPort portId='curve' accepts={['numeric']} />
        <span className={c('control-name')}>curve</span>
        <ChoiceField
          value={curveKind}
          options={CLIPPING_CURVE_KINDS}
          isDriven={frameProps.isPortDriven('curve')}
          onChanged={chosen => { if (isClippingCurveKind(chosen)) setCurveKind(chosen) }}
        />
      </div>
      <div className={c('control')}>
        <ControlPort portId='oversampling' accepts={['numeric']} />
        <span className={c('control-name')}>oversampling</span>
        <ChoiceField
          value={oversampling}
          options={OVERSAMPLINGS}
          isDriven={frameProps.isPortDriven('oversampling')}
          onChanged={chosen => { if (isOversampling(chosen)) setOversampling(chosen) }}
        />
      </div>
    </div>
  </SynthModule>
}
