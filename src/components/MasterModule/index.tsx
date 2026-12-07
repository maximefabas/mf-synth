import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { SynthModule } from '../SynthModule/index.js'
import './styles.css'

const c = clss('master-module')

const DEFAULT_VOLUME_PERCENTAGE = 50

// [WIP] A percentage because the slider is a native 0-100 range. Tone.js' own
// `Destination.volume` is in decibels, so wiring the two is also choosing which of the
// readings the interface shows.
export function MasterModule (): JSX.Element {
  const [volumePercentage, setVolumePercentage] = useState(DEFAULT_VOLUME_PERCENTAGE)
  return <SynthModule title='Master'>
    <div className={c()}>
      <input
        type='range'
        min={0}
        max={100}
        value={volumePercentage}
        onInput={e => setVolumePercentage(Number(e.currentTarget.value))}
      />
      <span className={c('value')}>{volumePercentage}%</span>
    </div>
  </SynthModule>
}
