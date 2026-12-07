import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('level-meter')

const SEGMENT_COUNT = 20

/** Where the scale changes colour, as a mixing desk does: green while there is headroom
 * left, amber over the last few decibels of it, red once the signal is past unity and
 * the strip is adding gain it cannot give back. */
const AMBER_FROM_DECIBELS = -12
const RED_FROM_DECIBELS = 0

type SegmentColor = 'green' | 'amber' | 'red'

function segmentColorOf (decibels: number): SegmentColor {
  if (decibels >= RED_FROM_DECIBELS) return 'red'
  if (decibels >= AMBER_FROM_DECIBELS) return 'amber'
  return 'green'
}

type Props = {
  /** One reading per channel, left first. A panned signal is only legible on a meter
   * that reads both, which is why there is a row for each rather than a single bar. */
  channelDecibels: number[]
  minDecibels: number
  maxDecibels: number
}

export function LevelMeter ({ channelDecibels, minDecibels, maxDecibels }: Props): JSX.Element {
  const segments = Array.from({ length: SEGMENT_COUNT }, (unusedValue, segmentIndex) => {
    const segmentDecibels = minDecibels
      + (((segmentIndex + 1) / SEGMENT_COUNT) * (maxDecibels - minDecibels))
    return { segmentDecibels, color: segmentColorOf(segmentDecibels) }
  })

  return <div className={c()}>
    {channelDecibels.map((decibels, channelIndex) => <div
      key={channelIndex}
      className={c('channel')}>
      {segments.map(({ segmentDecibels, color }) => <span
        key={segmentDecibels}
        className={c('segment', decibels >= segmentDecibels ? [color, 'lit'] : [color])}
      />)}
    </div>)}
  </div>
}
