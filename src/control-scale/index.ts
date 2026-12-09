/** What a cable carries, always and everywhere: a jack reads -1 to +1 and nothing else.
 * What that means for the parameter behind it is the scale's business, never the
 * cable's. */
export const FULL_SCALE_MINIMUM = -1
export const FULL_SCALE_MAXIMUM = 1

/** How a control's travel maps onto its values. `exponential` is for anything heard as a
 * ratio — a frequency, a drive — where equal travel has to mean equal multiplication,
 * and it needs both bounds above zero. */
export type ControlScaleCurve = 'linear' | 'exponential'

/** **One descriptor, three readings.** The jack builds its conversion curve from it, the
 * slider places its handle by it, and the number field prints and parses through it — so
 * a cable, a slider and a typed figure are the same quantity by construction rather than
 * by discipline. */
export type ControlScale = {
  min: number
  max: number
  curve: ControlScaleCurve
  /** How fine the value reads: the decimals a reading carries and the step a typed
   * figure moves by. It does not quantize what a cable delivers — a frequency scale
   * counted in whole hertz would be a semitone wide at the bottom of its range. */
  step: number
  unit?: string
}

function clamped (value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Full scale to the parameter's own terms: -1 is the minimum, +1 the maximum, and what
 * lies between follows the curve. This is what a jack's conversion curve is built from
 * and what the slider's handle is read through, which is the whole of why the two cannot
 * disagree. */
export function valueAtFullScale (scale: ControlScale, fullScaleValue: number): number {
  const progress = (clamped(fullScaleValue, FULL_SCALE_MINIMUM, FULL_SCALE_MAXIMUM) + 1) / 2
  if (scale.curve === 'exponential') return scale.min * Math.pow(scale.max / scale.min, progress)
  return scale.min + (progress * (scale.max - scale.min))
}

/** The way back, for a figure someone has typed and for placing a handle. */
export function fullScaleOfValue (scale: ControlScale, value: number): number {
  const held = clamped(value, scale.min, scale.max)
  const progress = scale.curve === 'exponential'
    ? Math.log(held / scale.min) / Math.log(scale.max / scale.min)
    : (held - scale.min) / (scale.max - scale.min)
  return (progress * 2) - 1
}

/** How many points the conversion curve holds. A `WaveShaper` interpolates between them,
 * so what matters is the curvature between two neighbours rather than their count: over
 * ten octaves this leaves an error of about a thousandth of a cent. */
const CONVERSION_CURVE_RESOLUTION = 4096

/** Any conversion from full scale, as a `WaveShaper` reads it. A shaper clamps its input
 * to -1 and +1 before reading the curve, so a cable cannot leave the scale however hard
 * it is driven.
 *
 * Most parameters want `controlScaleCurve` below. This one is for the parameter whose law
 * is not a scale — a balance, which is two opposed gains rather than one quantity. */
export function controlCurveOf (conversion: (fullScaleValue: number) => number): Float32Array {
  const curve = new Float32Array(CONVERSION_CURVE_RESOLUTION)
  for (let index = 0; index < CONVERSION_CURVE_RESOLUTION; index += 1) {
    const fullScaleValue = FULL_SCALE_MINIMUM
      + ((FULL_SCALE_MAXIMUM - FULL_SCALE_MINIMUM) * index / (CONVERSION_CURVE_RESOLUTION - 1))
    curve[index] = conversion(fullScaleValue)
  }
  return curve
}

/** The scale as a `WaveShaper` reads it — the conversion stage itself. */
export function controlScaleCurve (scale: ControlScale): Float32Array {
  return controlCurveOf(fullScaleValue => valueAtFullScale(scale, fullScaleValue))
}

/** How fine the value reads, in decimals: the reading's precision, the width that keeps
 * a slider from resizing under the pointer, and the rounding below. */
export function stepDecimalPlaces (scale: ControlScale): number {
  const stepText = String(scale.step)
  const separatorIndex = stepText.indexOf('.')
  return separatorIndex === -1 ? 0 : stepText.length - separatorIndex - 1
}

/** **A control lands on its own step where a cable does not.** A partial count is a whole
 * number of partials and `sine1.6` is not a waveform Tone can build, so the figure a
 * slider or a number field hands over is rounded to the step and held inside the bounds —
 * the conversion curve a jack reads stays continuous, that being the point of it. */
export function steppedValue (scale: ControlScale, value: number): number {
  const stepCount = Math.round((value - scale.min) / scale.step)
  const stepped = Number((scale.min + (stepCount * scale.step)).toFixed(stepDecimalPlaces(scale)))
  return clamped(stepped, scale.min, scale.max)
}

/** **A choice in a list, and the law a discrete jack converts by.** The count is what
 * divides full scale, not the indices: `n` options get `n` bands of equal width, so a
 * cable sweeping the hole dwells exactly as long on the first option as on any other.
 *
 * Reading `0` to `n - 1` as a `ControlScale` and rounding would not do that — it is the
 * right law for a quantity, where the two ends are real values a slider has to land on,
 * and it gives the first and last option half the width of the rest. A waveform list is
 * not a quantity: there is no distance between `square` and `sawtooth` to preserve. */
export function choiceIndexAtFullScale (choiceCount: number, fullScaleValue: number): number {
  if (choiceCount <= 0) return 0
  const progress = (clamped(fullScaleValue, FULL_SCALE_MINIMUM, FULL_SCALE_MAXIMUM) + 1) / 2
  return Math.min(choiceCount - 1, Math.floor(progress * choiceCount))
}

/** **A whole-numbered quantity, and the other law a discrete jack converts by** — a
 * partial count, a voice count, an octave. Here the scale *is* the parameter, so a cable
 * is read through it exactly as the slider is and then lands on the same step: `min` and
 * `max` are figures that have to be reachable, which is why the rounding is the one
 * `steppedValue` already does rather than the equal bands above. */
export function steppedValueAtFullScale (scale: ControlScale, fullScaleValue: number): number {
  return steppedValue(scale, valueAtFullScale(scale, fullScaleValue))
}
