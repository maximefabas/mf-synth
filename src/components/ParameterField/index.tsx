import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import {
  type ControlScale,
  FULL_SCALE_MAXIMUM,
  FULL_SCALE_MINIMUM,
  fullScaleOfValue,
  valueAtFullScale
} from '../../control-scale/index.js'
import './styles.css'

const c = clss('parameter-field')

export type ParameterDisplay = 'number' | 'range'

/** **A slider travels in full scale, exactly as a cable does**, and the same conversion
 * turns its position into the parameter's own terms. Twenty thousand positions is six
 * tenths of a cent across a ten-octave control, so one resolution serves every scale and
 * nothing has to be tuned per control. */
const FULL_SCALE_SLIDER_STEP = 0.0001

const UNSET_VALUE_READING = '—'

export function toggledParameterDisplay (display: ParameterDisplay): ParameterDisplay {
  return display === 'range' ? 'number' : 'range'
}

/** The step says how fine the parameter is, and so how many decimals a reading of it
 * is worth. Fixing them also fixes the reading's width, which is what keeps a slider
 * from resizing under the pointer. */
function decimalPlacesOf (step: number): number {
  const stepText = String(step)
  const separatorIndex = stepText.indexOf('.')
  return separatorIndex === -1 ? 0 : stepText.length - separatorIndex - 1
}

function formatValue (value: number, showsPositiveSign: boolean, decimalPlaces: number): string {
  return `${showsPositiveSign && value > 0 ? '+' : ''}${value.toFixed(decimalPlaces)}`
}

type Props = {
  value: number | null
  /** The parameter's own terms, and the one thing both the slider and the jack behind it
   * are read through. */
  controlScale: ControlScale
  showsPositiveSign?: boolean
  display: ParameterDisplay
  /** What is arriving down the cable, in the parameter's own terms — the module converts
   * what it samples before handing it over, through this same scale. A driven field stops
   * being a field: there is nothing left to set, so it is read rather than greyed out. */
  drivenValue?: number | null
  /** Where the slider sits while nothing has been chosen. A range has no position for
   * the absence of a value, so it borrows one and the reading beside it says unset. */
  unsetSliderValue: number
  onChanged: (value: number | null) => void
}

export function ParameterField ({
  value,
  controlScale,
  showsPositiveSign = false,
  display,
  drivenValue = null,
  unsetSliderValue,
  onChanged
}: Props): JSX.Element {
  const { min, max, step, unit } = controlScale
  const sliderValue = value ?? unsetSliderValue
  const isDriven = drivenValue !== null
  const decimalPlaces = decimalPlacesOf(step)
  const readingWidth = Math.max(
    formatValue(min, showsPositiveSign, decimalPlaces).length,
    formatValue(max, showsPositiveSign, decimalPlaces).length
  )

  if (isDriven) {
    const position = (fullScaleOfValue(controlScale, drivenValue) + 1) / 2
    return <div className={c()}>
      {display === 'range' && <div className={c('driven-track')}>
        <div
          className={c('driven-gauge')}
          style={{ '--PRV-driven-position': Math.min(1, Math.max(0, position)) }}
        />
      </div>}
      <span
        className={c('reading', { wide: display === 'number' })}
        style={{ '--PRV-reading-width': `${readingWidth}ch` }}>
        {formatValue(drivenValue, showsPositiveSign, decimalPlaces)}
      </span>
      {unit !== undefined && <span className={c('unit')}>{unit}</span>}
    </div>
  }

  return <div className={c()}>
    {display === 'number' && <input
      className={c('input')}
      type='number'
      min={min}
      max={max}
      step={step}
      value={value ?? ''}
      onInput={e => onChanged(e.currentTarget.value === '' ? null : Number(e.currentTarget.value))}
    />}
    {display === 'range' && <>
      <input
        className={c('input')}
        type='range'
        min={FULL_SCALE_MINIMUM}
        max={FULL_SCALE_MAXIMUM}
        step={FULL_SCALE_SLIDER_STEP}
        value={fullScaleOfValue(controlScale, sliderValue)}
        onInput={e => onChanged(valueAtFullScale(controlScale, Number(e.currentTarget.value)))}
      />
      <span
        className={c('reading')}
        style={{ '--PRV-reading-width': `${readingWidth}ch` }}>
        {value === null ? UNSET_VALUE_READING : formatValue(value, showsPositiveSign, decimalPlaces)}
      </span>
    </>}
    {unit !== undefined && <span className={c('unit')}>{unit}</span>}
  </div>
}
