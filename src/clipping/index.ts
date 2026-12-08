/** Where the knee leaves the straight line. Below it a signal passes untouched, above it
 * it bends into the ceiling. */
const KNEE_THRESHOLD = 0.9

/** How the ceiling is reached. `hard` is the exact corner a rail gives when an output
 * stage is driven past its supply, and the one a safety clamp wants since it alters
 * nothing below full scale. `knee` rounds the last tenth, which is what a real stage
 * does rather than cornering perfectly. */
export type ClippingCurveKind = 'hard' | 'knee'

export const CLIPPING_CURVE_KINDS: ClippingCurveKind[] = ['hard', 'knee']

export function isClippingCurveKind (value: string): value is ClippingCurveKind {
  return CLIPPING_CURVE_KINDS.includes(value as ClippingCurveKind)
}

/** Full scale, and the only ceiling this synth has: no module emits past it, and the
 * blocks that could — a sum, a number arriving from `numeric` — call this one. */
export const FULL_SCALE = 1

/** The shape itself, one sample at a time. Both the curve a `WaveShaper` reads and the
 * clamp the numeric boundary applies come from here, so the ceiling is one definition. */
export function clippedSample (value: number, curveKind: ClippingCurveKind): number {
  if (!Number.isFinite(value)) return 0
  const magnitude = Math.abs(value)
  const sign = value < 0 ? -1 : 1
  if (magnitude <= KNEE_THRESHOLD) return value
  if (curveKind === 'hard') return sign * Math.min(magnitude, FULL_SCALE)
  if (magnitude >= FULL_SCALE) return sign * FULL_SCALE
  const bendProgress = (magnitude - KNEE_THRESHOLD) / (FULL_SCALE - KNEE_THRESHOLD)
  return sign * (KNEE_THRESHOLD + (FULL_SCALE - KNEE_THRESHOLD) * Math.sin(Math.PI / 2 * bendProgress))
}

const CURVE_RESOLUTION = 4096

/** A `WaveShaper` reads its curve over an input domain of -1 to 1 and clamps anything
 * beyond to the end entries, so an identity curve is already a hard clipper and the knee
 * reaching full scale at 1 is what keeps the node and `clippedSample` agreeing past it. */
export function clippingCurve (curveKind: ClippingCurveKind): Float32Array {
  const curve = new Float32Array(CURVE_RESOLUTION)
  for (let index = 0; index < CURVE_RESOLUTION; index += 1) {
    const input = -FULL_SCALE + 2 * FULL_SCALE * index / (CURVE_RESOLUTION - 1)
    curve[index] = clippedSample(input, curveKind)
  }
  return curve
}

/** What a `WaveShaper` offers against the aliasing a corner produces: harmonics past
 * Nyquist fold back as grit, and running the shaper at two or four times the rate pushes
 * them up out of the way. A safety clamp wants `none`, a driven clipper `4x`, and the
 * cost sits entirely in the last of those. */
export const OVERSAMPLINGS: OverSampleType[] = ['none', '2x', '4x']

export function isOversampling (value: string): value is OverSampleType {
  return OVERSAMPLINGS.includes(value as OverSampleType)
}
