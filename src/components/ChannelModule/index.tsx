import { type JSX } from 'preact'
import { useState } from 'preact/hooks'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('channel-module')

const MIN_VOLUME_DECIBELS = -60
const MAX_VOLUME_DECIBELS = 6
const DEFAULT_VOLUME_DECIBELS = 0

// [WIP] The meter reads silence until something upstream produces a signal. What will
// drive it is a Tone.Meter the channel's own gain feeds, polled on requestAnimationFrame
// — Web Audio analysis is pull-based, so there is no event to subscribe to.
const SILENT_METER_DECIBELS = MIN_VOLUME_DECIBELS

/** A plus sign only above unity, where the channel genuinely adds gain. */
function formatDecibels (decibels: number): string {
  return `${decibels > 0 ? '+' : ''}${decibels} dB`
}

function decibelsToMeterRatio (decibels: number): number {
  const ratio = (decibels - MIN_VOLUME_DECIBELS) / (MAX_VOLUME_DECIBELS - MIN_VOLUME_DECIBELS)
  return Math.min(1, Math.max(0, ratio))
}

export function ChannelModule (frameProps: ModuleFrameProps): JSX.Element {
  const [volumeDecibels, setVolumeDecibels] = useState(DEFAULT_VOLUME_DECIBELS)
  const [isMuted, setIsMuted] = useState(false)
  const meterDecibels = SILENT_METER_DECIBELS

  return <SynthModule
    {...frameProps}
    title='Channel'
    outPortName={MAIN_OUT_PORT_NAME}
    inPorts={[{ id: 'input', name: 'input', value: formatDecibels(meterDecibels) }]}>
    <div className={c()}>
      <div className={c('volume')}>
        <input
          className={c('volume-slider')}
          type='range'
          min={MIN_VOLUME_DECIBELS}
          max={MAX_VOLUME_DECIBELS}
          step={1}
          value={volumeDecibels}
          onInput={e => setVolumeDecibels(Number(e.currentTarget.value))}
        />
        <span className={c('volume-value')}>{formatDecibels(volumeDecibels)}</span>
      </div>
      <label className={c('mute')}>
        <input
          type='checkbox'
          checked={isMuted}
          onInput={e => setIsMuted(e.currentTarget.checked)}
        />
        <span className={c('mute-label')}>mute</span>
      </label>
      <div className={c('meter')}>
        <div
          className={c('meter-level')}
          style={{ '--PRV-meter-ratio': decibelsToMeterRatio(meterDecibels) }}
        />
      </div>
    </div>
  </SynthModule>
}
