import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import { midiNoteNumberToName } from '../../midi/index.js'
import {
  type PortEvent,
  registerModuleEvents,
  unregisterModuleEvents
} from '../../events/index.js'
import {
  registerModuleNumeric,
  unregisterModuleNumeric,
  useNumericInput
} from '../../numeric/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  MAX_STRIP_VOLUME_DECIBELS,
  METER_CHANNEL_COUNT,
  MIN_STRIP_VOLUME_DECIBELS
} from '../../audio/strip.js'
import { LevelMeter } from '../LevelMeter/index.js'
import { type ModuleFrameProps, SynthModule } from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import './styles.css'

const c = clss('visualizer-module')

const INPUT_PORT_ID = 'input'
const EVENT_IN_PORT_ID = 'event-in'
const NUMERIC_IN_PORT_ID = 'numeric-in'

const DEFAULT_NUMERIC_MIN = -1
const DEFAULT_NUMERIC_MAX = 1
const NUMERIC_BOUND_LIMIT = 20000
const NUMERIC_BOUND_STEP = 0.01
const NUMERIC_HISTORY_LENGTH = 360
const NUMERIC_LINE_COLOR = '#ff3344'

/** How many frames of gate state the timeline keeps, which at sixty a second is about
 * six seconds of history — long enough to watch a voice be taken and given back. */
const GATE_HISTORY_LENGTH = 360
const GATE_OPEN_COLOR = '#ffaa00'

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

/** A gate has no value to plot, only a history: the last few seconds drawn as a band,
 * newest at the right. Open and closed as a word says nothing about a voice being
 * stolen; this does. */
function drawGateHistory (canvas: HTMLCanvasElement, history: boolean[]): void {
  resizeScope(canvas)
  const context = canvas.getContext('2d')
  if (context === null) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = GATE_OPEN_COLOR
  const columnWidth = canvas.width / GATE_HISTORY_LENGTH
  history.forEach((isOpen, historyIndex) => {
    if (!isOpen) return
    const x = (historyIndex + GATE_HISTORY_LENGTH - history.length) * columnWidth
    context.fillRect(x, 0, Math.ceil(columnWidth), canvas.height)
  })
}

/** The numeric history, plotted between the bounds the block is told to read it by —
 * a number has no natural range, so the graph has to be given one. */
function drawNumericHistory (
  canvas: HTMLCanvasElement,
  history: Array<number | null>,
  minimum: number,
  maximum: number
): void {
  resizeScope(canvas)
  const context = canvas.getContext('2d')
  if (context === null) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.beginPath()
  context.lineWidth = SCOPE_LINE_WIDTH * window.devicePixelRatio
  context.strokeStyle = NUMERIC_LINE_COLOR
  const span = maximum - minimum
  let hasMoved = false
  history.forEach((value, historyIndex) => {
    if (value === null) return
    const ratio = span === 0 ? 0.5 : (value - minimum) / span
    const x = ((historyIndex + NUMERIC_HISTORY_LENGTH - history.length) / NUMERIC_HISTORY_LENGTH)
      * canvas.width
    const y = (1 - Math.min(1, Math.max(0, ratio))) * canvas.height
    if (hasMoved) context.lineTo(x, y)
    else {
      context.moveTo(x, y)
      hasMoved = true
    }
  })
  context.stroke()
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

/** What its in port carries, read back three ways at once. Its out replicates its in
 * exactly — a unity gain with an analyser tapped off it — so it reads a patch without
 * altering it, the way a scope's thru does.
 *
 * The three readings answer different signals, which is why they are shown together
 * rather than chosen between: `value` is the whole of a control signal, where the buffer
 * holds one number, and averages to nothing on an audio one; the scope is what to read
 * an audio signal by; the meter says how loud it is. */
export function VisualizerModule (frameProps: ModuleFrameProps): JSX.Element {
  const [value, setValue] = useState(0)
  const [channelDecibels, setChannelDecibels] = useState<number[]>(
    Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS)
  )
  const [isGateOpen, setIsGateOpen] = useState(false)
  const [lastEventReading, setLastEventReading] = useState('--')
  const heldNoteNumbersRef = useRef<number[]>([])
  const waveformRef = useRef<Tone.Waveform | null>(null)
  const meterRef = useRef<Tone.Meter | null>(null)
  const scopeRef = useRef<HTMLCanvasElement>(null)
  const gateTimelineRef = useRef<HTMLCanvasElement>(null)
  const gateStateRef = useRef(false)
  const gateHistoryRef = useRef<boolean[]>([])
  const numericTimelineRef = useRef<HTMLCanvasElement>(null)
  const numericHistoryRef = useRef<Array<number | null>>([])
  const numericValueRef = useRef<number | null>(null)
  const numericBoundsRef = useRef({ minimum: DEFAULT_NUMERIC_MIN, maximum: DEFAULT_NUMERIC_MAX })
  const [numericMinimum, setNumericMinimum] = useState(DEFAULT_NUMERIC_MIN)
  const [numericMaximum, setNumericMaximum] = useState(DEFAULT_NUMERIC_MAX)
  const [numericBoundsDisplay, setNumericBoundsDisplay] = useState<ParameterDisplay>('number')
  const { value: numericValue, listener: numericListener } = useNumericInput(
    frameProps.isPortDriven(NUMERIC_IN_PORT_ID)
  )
  numericValueRef.current = numericValue
  numericBoundsRef.current = { minimum: numericMinimum, maximum: numericMaximum }

  // Built once, because a subscription points at the listener it was made with.
  // **There is no event out.** An out port feeds as many destinations as it likes, so a
  // thru buys an event nothing — patch the source at both the envelope and here — and an
  // out declaring one kind while forwarding gates and note streams alike would be a lie.
  const gateListenerRef = useRef((portEvent: PortEvent) => {
    // A gate is one voice going down and up; a note stream is a whole keyboard's worth,
    // so what the timeline draws for it is whether anything at all is held.
    if (portEvent.kind === 'gate') {
      gateStateRef.current = portEvent.isOpen
      setIsGateOpen(portEvent.isOpen)
      setLastEventReading(portEvent.isOpen ? 'gate on' : 'gate off')
    } else {
      heldNoteNumbersRef.current = portEvent.note.type === 'note-on'
        ? [...heldNoteNumbersRef.current, portEvent.note.noteNumber]
        : heldNoteNumbersRef.current.filter(noteNumber => noteNumber !== portEvent.note.noteNumber)
      gateStateRef.current = heldNoteNumbersRef.current.length > 0
      setIsGateOpen(gateStateRef.current)
      setLastEventReading(`${portEvent.note.type} ${midiNoteNumberToName(portEvent.note.noteNumber)}`)
    }
  })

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
      outputs: { [OUTPUT_PORT_ID]: gain },
      inputs: { [INPUT_PORT_ID]: gain }
    })
    registerModuleEvents(moduleId, {
      emitters: {},
      listeners: { [EVENT_IN_PORT_ID]: gateListenerRef.current }
    })
    registerModuleNumeric(moduleId, {
      emitters: {},
      listeners: { [NUMERIC_IN_PORT_ID]: numericListener }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      unregisterModuleEvents(moduleId)
      unregisterModuleNumeric(moduleId)
      gain.dispose()
      waveform.dispose()
      meter.dispose()
      waveformRef.current = null
      meterRef.current = null
    }
  }, [moduleId, numericListener])

  // Web Audio analysis is pull-based, so every reading is taken once a frame. The scope
  // draws straight to its canvas rather than through state: sixty renders a second to
  // move a line is work nobody needs done.
  useEffect(() => {
    let frameRequest = requestAnimationFrame(function read (): void {
      const waveform = waveformRef.current
      const meter = meterRef.current
      if (meter !== null) {
        const level = meter.getValue()
        setChannelDecibels(typeof level === 'number' ? [level] : level)
      }
      if (waveform !== null) {
        const samples = waveform.getValue()
        setValue(meanOf(samples))
        if (scopeRef.current !== null) drawScope(scopeRef.current, samples)
      }
      const history = gateHistoryRef.current
      history.push(gateStateRef.current)
      if (history.length > GATE_HISTORY_LENGTH) history.shift()
      if (gateTimelineRef.current !== null) drawGateHistory(gateTimelineRef.current, history)
      const numericHistory = numericHistoryRef.current
      numericHistory.push(numericValueRef.current)
      if (numericHistory.length > NUMERIC_HISTORY_LENGTH) numericHistory.shift()
      if (numericTimelineRef.current !== null) {
        const { minimum, maximum } = numericBoundsRef.current
        drawNumericHistory(numericTimelineRef.current, numericHistory, minimum, maximum)
      }
      frameRequest = requestAnimationFrame(read)
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [])

  return <SynthModule
    {...frameProps}
    title='Visualizer'
    outBands={[
      { ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }
    ]}
    inPorts={[
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] },
      { id: EVENT_IN_PORT_ID, name: 'events', accepts: ['gate', 'note-stream'] },
      { id: NUMERIC_IN_PORT_ID, name: 'numeric', accepts: ['numeric'] }
    ]}>
    <div className={c()}>
      <div className={c('reading')}>
        <span className={c('reading-name')}>value</span>
        <span className={c('value')}>{value.toFixed(4)}</span>
      </div>
      <canvas
        ref={scopeRef}
        className={c('scope')}
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>events</span>
        <span className={c('value')}>{isGateOpen ? lastEventReading : `${lastEventReading} (closed)`}</span>
      </div>
      <canvas
        ref={gateTimelineRef}
        className={c('gate-timeline')}
      />
      <div className={c('reading')}>
        <span className={c('reading-name')}>numeric</span>
        <span className={c('value')}>
          {numericValue === null ? '--' : numericValue.toFixed(4)}
        </span>
      </div>
      <canvas
        ref={numericTimelineRef}
        className={c('scope')}
      />
      <div className={c('reading')}>
        <button
          className={c('reading-name', 'toggle')}
          type='button'
          onClick={() => setNumericBoundsDisplay(toggledParameterDisplay(numericBoundsDisplay))}>
          min
        </button>
        <ParameterField
          value={numericMinimum}
          min={-NUMERIC_BOUND_LIMIT}
          max={NUMERIC_BOUND_LIMIT}
          step={NUMERIC_BOUND_STEP}
          showsPositiveSign
          display={numericBoundsDisplay}
          unsetSliderValue={DEFAULT_NUMERIC_MIN}
          onChanged={value => setNumericMinimum(value ?? DEFAULT_NUMERIC_MIN)}
        />
      </div>
      <div className={c('reading')}>
        <button
          className={c('reading-name', 'toggle')}
          type='button'
          onClick={() => setNumericBoundsDisplay(toggledParameterDisplay(numericBoundsDisplay))}>
          max
        </button>
        <ParameterField
          value={numericMaximum}
          min={-NUMERIC_BOUND_LIMIT}
          max={NUMERIC_BOUND_LIMIT}
          step={NUMERIC_BOUND_STEP}
          showsPositiveSign
          display={numericBoundsDisplay}
          unsetSliderValue={DEFAULT_NUMERIC_MAX}
          onChanged={value => setNumericMaximum(value ?? DEFAULT_NUMERIC_MAX)}
        />
      </div>
      <div className={c('reading')}>
        <span className={c('reading-name')}>level</span>
        <LevelMeter
          channelDecibels={channelDecibels}
          minDecibels={MIN_STRIP_VOLUME_DECIBELS}
          maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
        />
      </div>
    </div>
  </SynthModule>
}
