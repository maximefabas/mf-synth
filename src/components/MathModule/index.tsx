import { type JSX } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  createSampledControlJack,
  registerModuleAudio,
  type SampledControlJack,
  unregisterModuleAudio,
  useDrivenChoice
} from '../../audio/index.js'
import {
  CLIPPING_CURVE_KINDS,
  type ClippingCurveKind,
  clippedSample,
  FULL_SCALE,
  isClippingCurveKind,
  isOversampling,
  OVERSAMPLINGS
} from '../../clipping/index.js'
import { controlCurveOf } from '../../control-scale/index.js'
import {
  type ExpressionProgram,
  IDENTITY_EXPRESSION_PROGRAM,
  isBlankStep,
  useExpressionProgram
} from '../../expression/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import { ExpressionEditor } from '../ExpressionEditor/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  ModuleRowValue,
  SynthModule
} from '../SynthModule/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('math-module')

const INPUT_PORT_ID = 'input'
const CEILING_PORT_ID = 'ceiling'
const OVERSAMPLING_PORT_ID = 'oversampling'

const DEFAULT_CEILING_KIND: ClippingCurveKind = 'hard'
const DEFAULT_OVERSAMPLING: OverSampleType = 'none'

/** How fine the range reads. Three decimals, because full scale is two units wide and
 * what the reading has to show is which part of it the formula covers. */
const RANGE_DECIMAL_PLACES = 3

type Settings = {
  program: ExpressionProgram
  ceilingKind: ClippingCurveKind
  oversampling: OverSampleType
}

/** A voltage in, the same voltage put through an expression, out. **It is a `WaveShaper`
 * and not a sampler**, which is the whole of why it is worth having: an expression is a
 * pure function of one input, and that is exactly what a shaper's curve is, so the
 * formula is baked into 4096 points once and then runs **per sample** rather than once a
 * frame. `abs(IN)` is a rectifier, `sign(IN)` a squarer, `IN*IN*IN` a distortion — none
 * of which a block reading the voltage once a frame could be.
 *
 * It replaced three blocks on 2026-12-09: itself, `CV -> Numeric` and `Numeric -> CV`,
 * which existed only to get a number out of Web Audio and back in. A curve crosses that
 * boundary without leaving the audio thread at all.
 *
 * **The ceiling is applied to the curve, not to the signal**, because a formula is free
 * to return anything and nothing downstream would catch an over-range voltage: a float32
 * graph clips nowhere, so it would travel intact and take the whole mix down at the DAC.
 * A shaper already clamps its *input* domain to ±1; this is the other half.
 *
 * A curve cannot hold state, so what belongs here is anything that answers one input
 * with one output, and nothing that remembers — a comparator with a hysteresis is a
 * block of its own for exactly that reason. */
export function MathModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform, isResultValid } = expressionProgram
  const [ceilingKind, setCeilingKind] = useState(loaded?.ceilingKind ?? DEFAULT_CEILING_KIND)
  const [oversampling, setOversampling] = useState(loaded?.oversampling ?? DEFAULT_OVERSAMPLING)
  const shaperRef = useRef<Tone.WaveShaper | null>(null)

  const { moduleId } = frameProps
  const drivenCeilingKind = useDrivenChoice(
    moduleId,
    CEILING_PORT_ID,
    CLIPPING_CURVE_KINDS,
    frameProps.isPortDriven(CEILING_PORT_ID)
  )
  const drivenOversampling = useDrivenChoice(
    moduleId,
    OVERSAMPLING_PORT_ID,
    OVERSAMPLINGS,
    frameProps.isPortDriven(OVERSAMPLING_PORT_ID)
  )
  const ceilingKindInUse = drivenCeilingKind ?? ceilingKind
  const oversamplingInUse = drivenOversampling ?? oversampling

  // The formula's own range, read off the curve before the ceiling touches it — which is
  // what lets the reading say the expression left full scale rather than only showing the
  // flattened result.
  const expressionCurve = useMemo(() => controlCurveOf(transform), [transform])
  const shapedCurve = useMemo(
    () => expressionCurve.map(sample => clippedSample(sample, ceilingKindInUse)),
    [expressionCurve, ceilingKindInUse]
  )
  const lowest = expressionCurve.reduce((held, sample) => Math.min(held, sample), Infinity)
  const highest = expressionCurve.reduce((held, sample) => Math.max(held, sample), -Infinity)

  useEffect(() => {
    const shaper = new Tone.WaveShaper({ mapping: shapedCurve })
    const ceilingJack = createSampledControlJack()
    const oversamplingJack = createSampledControlJack()
    const controlJacks: Record<string, SampledControlJack> = {
      [CEILING_PORT_ID]: ceilingJack,
      [OVERSAMPLING_PORT_ID]: oversamplingJack
    }
    shaperRef.current = shaper
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: shaper },
      inputs: {
        [INPUT_PORT_ID]: shaper,
        ...Object.fromEntries(Object.entries(controlJacks)
          .map(([portId, controlJack]) => [portId, controlJack.input]))
      }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      Object.values(controlJacks).forEach(controlJack => controlJack.dispose())
      shaper.dispose()
      shaperRef.current = null
    }
  }, [moduleId])

  useEffect(() => {
    const shaper = shaperRef.current
    if (shaper === null) return
    shaper.curve = shapedCurve
    shaper.oversample = oversamplingInUse
  }, [shapedCurve, oversamplingInUse])

  useModuleSettingsReader<Settings>(moduleId, {
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    },
    ceilingKind,
    oversampling
  })

  const isLeavingFullScale = lowest < -FULL_SCALE || highest > FULL_SCALE

  return <SynthModule
    {...frameProps}
    title='Math'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <ExpressionEditor
      state={expressionProgram}
      inputDescription='the voltage arriving, -1 to 1'
    />
    <ModuleRow>
      <ControlPort portId={CEILING_PORT_ID} accepts={['signal']} />
      <ModuleRowName>ceiling</ModuleRowName>
      <ChoiceField
        value={ceilingKind}
        options={CLIPPING_CURVE_KINDS}
        isDriven={frameProps.isPortDriven(CEILING_PORT_ID)}
        drivenValue={drivenCeilingKind}
        onChanged={chosen => { if (isClippingCurveKind(chosen)) setCeilingKind(chosen) }}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={OVERSAMPLING_PORT_ID} accepts={['signal']} />
      <ModuleRowName>oversampling</ModuleRowName>
      <ChoiceField
        value={oversampling}
        options={OVERSAMPLINGS}
        isDriven={frameProps.isPortDriven(OVERSAMPLING_PORT_ID)}
        drivenValue={drivenOversampling}
        onChanged={chosen => { if (isOversampling(chosen)) setOversampling(chosen) }}
      />
    </ModuleRow>
    {/* What the formula maps full scale onto, which is the one thing worth reading off a
        curve: a live figure is what a `Scope` is for. */}
    <ModuleRow>
      <ModuleRowName>range</ModuleRowName>
      <ModuleRowValue isRefused={!isResultValid}>
        {`${lowest.toFixed(RANGE_DECIMAL_PLACES)} .. ${highest.toFixed(RANGE_DECIMAL_PLACES)}`}
      </ModuleRowValue>
      <span className={c('note')}>
        {!isResultValid ? 'does not parse' : isLeavingFullScale ? 'clipped' : ''}
      </span>
    </ModuleRow>
  </SynthModule>
}
