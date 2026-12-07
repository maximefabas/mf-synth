import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('parameter-field')

export type ParameterDisplay = 'number' | 'range'

export type ParameterScale = 'linear' | 'logarithmic'

/** A logarithmic slider cannot run on the parameter's own step — that step is a
 * distance in hertz while the slider travels in decades — so it runs on the unit
 * interval and converts on the way out. */
const LOGARITHMIC_SLIDER_STEP = 0.001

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

function logarithmicSliderPositionOf (value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value))
  return Math.log(clamped / min) / Math.log(max / min)
}

function valueAtLogarithmicSliderPosition (
  position: number,
  min: number,
  max: number,
  step: number
): number {
  const raw = min * Math.pow(max / min, position)
  return Math.min(max, Math.max(min, Math.round(raw / step) * step))
}

type Props = {
  value: number | null
  min: number
  max: number
  step: number
  /** Left out where the figure stands on its own, or where what follows it is the
   * module's own business rather than a unit. */
  unit?: string
  display: ParameterDisplay
  scale?: ParameterScale
  showsPositiveSign?: boolean
  /** What is arriving down the cable, when one is plugged in. A driven field stops
   * being a field: there is nothing left to set, so it is read rather than greyed out. */
  drivenValue?: number | null
  /** Where the slider sits while nothing has been chosen. A range has no position for
   * the absence of a value, so it borrows one and the reading beside it says unset. */
  unsetSliderValue: number
  onChanged: (value: number | null) => void
}

export function ParameterField ({
  value,
  min,
  max,
  step,
  unit,
  display,
  scale = 'linear',
  showsPositiveSign = false,
  drivenValue = null,
  unsetSliderValue,
  onChanged
}: Props): JSX.Element {
  const isLogarithmic = scale === 'logarithmic'
  const sliderValue = value ?? unsetSliderValue
  const isDriven = drivenValue !== null
  const decimalPlaces = decimalPlacesOf(step)
  const readingWidth = Math.max(
    formatValue(min, showsPositiveSign, decimalPlaces).length,
    formatValue(max, showsPositiveSign, decimalPlaces).length
  )

  if (isDriven) {
    const shownValue = isLogarithmic
      ? Math.min(max, Math.max(min, drivenValue))
      : drivenValue
    const position = isLogarithmic
      ? logarithmicSliderPositionOf(shownValue, min, max)
      : (shownValue - min) / (max - min)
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
        min={isLogarithmic ? 0 : min}
        max={isLogarithmic ? 1 : max}
        step={isLogarithmic ? LOGARITHMIC_SLIDER_STEP : step}
        value={isLogarithmic ? logarithmicSliderPositionOf(sliderValue, min, max) : sliderValue}
        onInput={e => {
          const sliderReading = Number(e.currentTarget.value)
          onChanged(isLogarithmic
            ? valueAtLogarithmicSliderPosition(sliderReading, min, max, step)
            : sliderReading)
        }}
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
