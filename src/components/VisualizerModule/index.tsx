import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import {
  MAX_STRIP_VOLUME_DECIBELS,
  METER_CHANNEL_COUNT,
  MIN_STRIP_VOLUME_DECIBELS
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { MAIN_OUT_PORT_ID, MAIN_OUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('visualizer-module')

const INPUT_PORT_ID = 'input'

export const VISUALIZER_MODES = ['value', 'scope', 'meter'] as const

export type VisualizerMode = (typeof VISUALIZER_MODES)[number]

function isVisualizerMode (value: string): value is VisualizerMode {
  return (VISUALIZER_MODES as readonly string[]).includes(value)
}

const WAVEFORM_SAMPLE_COUNT = 1024
const SCOPE_LINE_WIDTH = 2
const SCOPE_LINE_COLOR = '#0000ff'

function meanOf (samples: Float32Array): number {
  if (samples.length === 0) return 0
  let total = 0
  samples.forEach(sample => { total += sample })
  return total / samples.length
}

/** The canvas is sized in device pixels and scaled back down by its own stylesheet, or
 * a line two pixels wide is drawn blurred on a dense screen. */
function resizeScope (canvas: HTMLCanvasElement): void {
  const pixelRatio = window.devicePixelRatio
  const width = Math.round(canvas.clientWidth * pixelRatio)
  const height = Math.round(canvas.clientHeight * pixelRatio)
  if (canvas.width === width && canvas.height === height) return
  canvas.width = width
  canvas.height = height
}

function drawScope (canvas: HTMLCanvasElement, samples: Float32Array): void {
  resizeScope(canvas)
  const context = canvas.getContext('2d')
  if (context === null || samples.length === 0) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.beginPath()
  context.lineWidth = SCOPE_LINE_WIDTH * window.devicePixelRatio
  context.strokeStyle = SCOPE_LINE_COLOR
  samples.forEach((sample, sampleIndex) => {
    const x = (sampleIndex / (samples.length - 1)) * canvas.width
    const y = ((1 - Math.max(-1, Math.min(1, sample))) / 2) * canvas.height
    if (sampleIndex === 0) context.moveTo(x, y)
    else context.lineTo(x, y)
  })
  context.stroke()
}

/** What its in port carries, read back and shown. Its out replicates its in exactly —
 * a unity gain with an analyser tapped off it — so it reads a patch without altering
 * it, the way a scope's thru does.
 *
 * `value` is the only reading that means anything on a control signal, where the whole
 * buffer holds one number; on an audio signal it averages to nothing, which is itself
 * the answer, and `scope` is what to look at instead. */
export function VisualizerModule (frameProps: ModuleFrameProps): JSX.Element {
  const [mode, setMode] = useState<VisualizerMode>('value')
  const [value, setValue] = useState(0)
  const [channelDecibels, setChannelDecibels] = useState<number[]>(
    Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS)
  )
  const waveformRef = useRef<Tone.Waveform | null>(null)
  const meterRef = useRef<Tone.Meter | null>(null)
  const scopeRef = useRef<HTMLCanvasElement>(null)

  const { moduleId } = frameProps
  useEffect(() => {
    const gain = new Tone.Gain(1)
    const waveform = new Tone.Waveform(WAVEFORM_SAMPLE_COUNT)
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    gain.connect(waveform)
    gain.connect(meter)
    waveformRef.current = waveform
    meterRef.current = meter
    registerModuleAudio(moduleId, {
      outputs: { [MAIN_OUT_PORT_ID]: gain },
      inputs: { [INPUT_PORT_ID]: gain }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      gain.dispose()
      waveform.dispose()
      meter.dispose()
      waveformRef.current = null
      meterRef.current = null
    }
  }, [moduleId])

  // Web Audio analysis is pull-based, so a reading is taken once a frame. `scope` draws
  // straight to its canvas rather than through state: sixty renders a second to move a
  // line is work nobody needs done.
  useEffect(() => {
    let frameRequest = requestAnimationFrame(function read (): void {
      const waveform = waveformRef.current
      const meter = meterRef.current
      if (mode === 'meter' && meter !== null) {
        const level = meter.getValue()
        setChannelDecibels(typeof level === 'number' ? [level] : level)
      }
      if (mode === 'value' && waveform !== null) setValue(meanOf(waveform.getValue()))
      if (mode === 'scope' && waveform !== null && scopeRef.current !== null) {
        drawScope(scopeRef.current, waveform.getValue())
      }
      frameRequest = requestAnimationFrame(read)
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [mode])

  return <SynthModule
    {...frameProps}
    title='Visualizer'
    outBands={[{ ports: [{ id: MAIN_OUT_PORT_ID, name: MAIN_OUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[{ id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] }]}>
    <div className={c()}>
      <label className={c('control')}>
        <span className={c('control-name')}>mode</span>
        <select
          value={mode}
          onChange={e => {
            const chosen = e.currentTarget.value
            if (isVisualizerMode(chosen)) setMode(chosen)
          }}>
          {VISUALIZER_MODES.map(candidate => <option
            key={candidate}
            value={candidate}>
            {candidate}
          </option>)}
        </select>
      </label>
      {mode === 'value' && <div className={c('value')}>{value.toFixed(4)}</div>}
      {mode === 'scope' && <canvas
        ref={scopeRef}
        className={c('scope')}
      />}
      {mode === 'meter' && <LevelMeter
        channelDecibels={channelDecibels}
        minDecibels={MIN_STRIP_VOLUME_DECIBELS}
        maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
      />}
    </div>
  </SynthModule>
}
