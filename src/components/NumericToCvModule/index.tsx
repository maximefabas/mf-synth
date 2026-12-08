import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  CLIPPING_CURVE_KINDS,
  type ClippingCurveKind,
  clippedSample,
  FULL_SCALE,
  isClippingCurveKind
} from '../../clipping/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericInput
} from '../../numeric/index.js'
import {
  type ExpressionProgram,
  IDENTITY_EXPRESSION_PROGRAM,
  isBlankStep,
  useExpressionProgram
} from '../../expression/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import { ExpressionEditor } from '../ExpressionEditor/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('numeric-to-cv-module')

const INPUT_PORT_ID = 'input'

const DEFAULT_CEILING_KIND: ClippingCurveKind = 'hard'

type Settings = {
  program: ExpressionProgram
  ceilingKind: ClippingCurveKind
}

/** The way back into Web Audio: a number becomes a constant signal, which is what a
 * control voltage is between two changes. It moves at the rate numbers move — once a
 * frame — so it drives a parameter rather than shaping a sound.
 *
 * **It is also the one boundary where the full-scale ceiling has to be applied.**
 * `numeric` is the single domain outside it, an expression returning whatever arithmetic
 * gives it, and nothing downstream would catch an over-range voltage: a float32 graph
 * clips nowhere, so it would travel intact and take the whole mix down at the DAC rather
 * than announcing itself. The ceiling is the same curve the `Clipper` owns — the exact
 * corner, or the rounded knee a real circuit's rail gives.
 *
 * **A value arithmetic cannot answer for is refused rather than written.** `NaN` and
 * `Infinity` poison a `Param` without recovering, so the signal keeps what it last held
 * and the reading says so, which is what an unparseable formula already does one field
 * up. */
export function NumericToCvModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const expressionProgram = useExpressionProgram(loaded?.program ?? IDENTITY_EXPRESSION_PROGRAM)
  const { transform } = expressionProgram
  const [ceilingKind, setCeilingKind] = useState(loaded?.ceilingKind ?? DEFAULT_CEILING_KIND)
  const [emittedValue, setEmittedValue] = useState(0)
  const [isRefusing, setIsRefusing] = useState(false)
  const signalRef = useRef<Tone.Signal<'number'> | null>(null)
  const { value, listener } = useNumericInput(frameProps.isPortDriven(INPUT_PORT_ID))

  const { moduleId } = frameProps
  useEffect(() => {
    const signal = new Tone.Signal({ value: 0, units: 'number' })
    signalRef.current = signal
    registerModuleAudio(moduleId, { outputs: { [OUTPUT_PORT_ID]: signal }, inputs: {} })
    registerModuleNumeric(moduleId, { emitters: {}, listeners: { [INPUT_PORT_ID]: listener } })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleNumeric(moduleId)
      signal.dispose()
      signalRef.current = null
    }
  }, [moduleId, listener])

  useEffect(() => {
    const signal = signalRef.current
    if (signal === null) return
    const computed = value === null ? 0 : transform(value)
    if (!Number.isFinite(computed)) {
      setIsRefusing(true)
      return
    }
    const emitted = clippedSample(computed, ceilingKind)
    setIsRefusing(false)
    setEmittedValue(emitted)
    signal.value = emitted
  }, [value, transform, ceilingKind])

  useModuleSettingsReader<Settings>(moduleId, {
    program: {
      steps: expressionProgram.program.steps.filter(step => !isBlankStep(step)),
      result: expressionProgram.program.result
    },
    ceilingKind
  })

  const computedValue = value === null ? 0 : transform(value)
  const isClipping = Number.isFinite(computedValue) && Math.abs(computedValue) > FULL_SCALE

  return <SynthModule
    {...frameProps}
    title='Numeric -> CV'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['numeric'] }]}>
    <div className={c()}>
      <ExpressionEditor
        state={expressionProgram}
        inputDescription='the number arriving'
      />
      <div className={c('control')}>
        <span className={c('reading-name')}>ceiling</span>
        <ChoiceField
          value={ceilingKind}
          options={CLIPPING_CURVE_KINDS}
          isDriven={false}
          onChanged={chosen => { if (isClippingCurveKind(chosen)) setCeilingKind(chosen) }}
        />
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>out</span>
        <span className={c('value', { refused: isRefusing })}>
          {value === null ? '--' : emittedValue.toFixed(4)}
        </span>
        <span className={c('note')}>
          {isRefusing ? 'held' : isClipping ? 'clipped' : ''}
        </span>
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>in</span>
        <span className={c('value')}>{value === null ? '--' : value.toFixed(4)}</span>
      </div>
    </div>
  </SynthModule>
}
