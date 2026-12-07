import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('level-meter')

const SEGMENT_COUNT = 20

/** Where the scale changes colour, as a mixing desk does: green while there is headroom
 * left, amber over the last few decibels of it, red once the signal is past unity and
 * the channel is adding gain it cannot give back. */
const AMBER_FROM_DECIBELS = -12
const RED_FROM_DECIBELS = 0

type SegmentColor = 'green' | 'amber' | 'red'

function segmentColorOf (decibels: number): SegmentColor {
  if (decibels >= RED_FROM_DECIBELS) return 'red'
  if (decibels >= AMBER_FROM_DECIBELS) return 'amber'
  return 'green'
}

type Props = {
  decibels: number
  minDecibels: number
  maxDecibels: number
}

export function LevelMeter ({ decibels, minDecibels, maxDecibels }: Props): JSX.Element {
  const segments = Array.from({ length: SEGMENT_COUNT }, (unusedValue, segmentIndex) => {
    const segmentDecibels = minDecibels
      + (((segmentIndex + 1) / SEGMENT_COUNT) * (maxDecibels - minDecibels))
    return { segmentDecibels, isLit: decibels >= segmentDecibels }
  })

  return <div className={c()}>
    {segments.map(({ segmentDecibels, isLit }) => <span
      key={segmentDecibels}
      className={c('segment', isLit
        ? [segmentColorOf(segmentDecibels), 'lit']
        : [segmentColorOf(segmentDecibels)])}
    />)}
  </div>
}
