import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import { registerModuleAudio, unregisterModuleAudio } from '../../audio/index.js'
import { isGateOpenAtFullScale } from '../../gate/index.js'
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
import {
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  ModuleRowValue,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { type ControlScale } from '../../control-scale/index.js'
import './styles.css'

const c = clss('scope-module')

const INPUT_PORT_ID = 'input'
const EVENT_IN_PORT_ID = 'event-in'
const NUMERIC_IN_PORT_ID = 'numeric-in'

const DEFAULT_NUMERIC_MIN = -1
const DEFAULT_NUMERIC_MAX = 1
const NUMERIC_BOUND_LIMIT = 20000
const NUMERIC_BOUND_STEP = 0.01

const NUMERIC_BOUND_SCALE: ControlScale = {
  min: -NUMERIC_BOUND_LIMIT,
  max: NUMERIC_BOUND_LIMIT,
  curve: 'linear',
  step: NUMERIC_BOUND_STEP
}
const NUMERIC_LINE_COLOR = '#ff3344'

const IDLE_READING = '--'

const IDLE_CHANNEL_DECIBELS = Array.from(
  { length: METER_CHANNEL_COUNT },
  () => MIN_STRIP_VOLUME_DECIBELS
)

/** How much of the past both timelines hold — long enough to watch a voice be taken and
 * given back. **Counted in seconds and not in frames**: a frame is 1/60 of a second on
 * one screen, 1/120 on another and a tenth of one in a backgrounded tab, so a strip
 * measured in frames showed a different span on every machine and said so nowhere. */
const TIMELINE_WINDOW_SECONDS = 6
/** The signal colour, because a gate is a signal — the strip paints the same substance
 * the oscilloscope above it does, read the other way. */
const GATE_OPEN_COLOR = '#0000ff'

type GateSample = {
  atSeconds: number
  isOpen: boolean
}

type NumericSample = {
  atSeconds: number
  value: number | null
}

function nowInSeconds (): number {
  return performance.now() / 1000
}

/** Samples leave by age rather than by count, which is the whole of what makes the span
 * a span. They arrive in order, so the oldest are always at the front. */
function dropSamplesBeforeWindow (samples: Array<{ atSeconds: number }>, nowSeconds: number): void {
  const windowStart = nowSeconds - TIMELINE_WINDOW_SECONDS
  while (samples.length > 0 && (samples[0]?.atSeconds ?? nowSeconds) < windowStart) samples.shift()
}

function timelineOffsetX (atSeconds: number, nowSeconds: number, width: number): number {
  const windowStart = nowSeconds - TIMELINE_WINDOW_SECONDS
  return ((atSeconds - windowStart) / TIMELINE_WINDOW_SECONDS) * width
}

/** How many rows each drawing stands in. The oscilloscope needs the height to read a
 * shape in; a gate is one bit and needs only to be seen. */
const WAVEFORM_ROW_SPAN = 3
const TIMELINE_ROW_SPAN = 1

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

function clearScope (canvas: HTMLCanvasElement): void {
  resizeScope(canvas)
  const context = canvas.getContext('2d')
  if (context === null) return
  context.clearRect(0, 0, canvas.width, canvas.height)
}

/** A gate read as a gate: the last few seconds of the in port drawn as a band, newest at
 * the right. Open and closed as a word says nothing about a voice being stolen; this
 * does. */
function drawGateHistory (
  canvas: HTMLCanvasElement,
  history: GateSample[],
  nowSeconds: number
): void {
  resizeScope(canvas)
  const context = canvas.getContext('2d')
  if (context === null) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = GATE_OPEN_COLOR
  // A sample holds until the next one, so a bar is as wide as the time it covered rather
  // than as wide as one frame — which is what keeps a throttled tab honest.
  history.forEach((sample, sampleIndex) => {
    if (!sample.isOpen) return
    const until = history[sampleIndex + 1]?.atSeconds ?? nowSeconds
    const x = timelineOffsetX(sample.atSeconds, nowSeconds, canvas.width)
    const width = timelineOffsetX(until, nowSeconds, canvas.width) - x
    context.fillRect(x, 0, Math.max(1, Math.ceil(width)), canvas.height)
  })
}

/** The numeric history, plotted between the bounds the block is told to read it by —
 * a number has no natural range, so the graph has to be given one. */
function drawNumericHistory (
  canvas: HTMLCanvasElement,
  history: NumericSample[],
  minimum: number,
  maximum: number,
  nowSeconds: number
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
  history.forEach(sample => {
    if (sample.value === null) return
    const ratio = span === 0 ? 0.5 : (sample.value - minimum) / span
    const x = timelineOffsetX(sample.atSeconds, nowSeconds, canvas.width)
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
export function ScopeModule (frameProps: ModuleFrameProps): JSX.Element {
  const [value, setValue] = useState<number | null>(null)
  const [channelDecibels, setChannelDecibels] = useState<number[]>(IDLE_CHANNEL_DECIBELS)
  const [isGateOpen, setIsGateOpen] = useState<boolean | null>(null)
  const [heldNoteCount, setHeldNoteCount] = useState(0)
  const [lastEventReading, setLastEventReading] = useState(IDLE_READING)
  const heldNoteNumbersRef = useRef<number[]>([])
  const waveformRef = useRef<Tone.Waveform | null>(null)
  const meterRef = useRef<Tone.Meter | null>(null)
  const scopeRef = useRef<HTMLCanvasElement>(null)
  const gateTimelineRef = useRef<HTMLCanvasElement>(null)
  const gateStateRef = useRef(false)
  const gateHistoryRef = useRef<GateSample[]>([])
  const numericTimelineRef = useRef<HTMLCanvasElement>(null)
  const numericHistoryRef = useRef<NumericSample[]>([])
  const numericValueRef = useRef<number | null>(null)
  const numericBoundsRef = useRef({ minimum: DEFAULT_NUMERIC_MIN, maximum: DEFAULT_NUMERIC_MAX })
  const [numericMinimum, setNumericMinimum] = useState(DEFAULT_NUMERIC_MIN)
  const [numericMaximum, setNumericMaximum] = useState(DEFAULT_NUMERIC_MAX)
  const [numericBoundsDisplay, setNumericBoundsDisplay] = useState<ParameterDisplay>('number')
  const isInputCabled = frameProps.isPortDriven(INPUT_PORT_ID)
  const isNoteStreamCabled = frameProps.isPortDriven(EVENT_IN_PORT_ID)
  const { value: numericValue, listener: numericListener } = useNumericInput(
    frameProps.isPortDriven(NUMERIC_IN_PORT_ID)
  )
  const isInputCabledRef = useRef(isInputCabled)
  isInputCabledRef.current = isInputCabled
  numericValueRef.current = numericValue
  numericBoundsRef.current = { minimum: numericMinimum, maximum: numericMaximum }

  // Built once, because a subscription points at the listener it was made with.
  // **There is no event out.** An out port feeds as many destinations as it likes, so a
  // thru buys an event nothing: patch the source at both the envelope and here.
  const noteStreamListenerRef = useRef((portEvent: PortEvent) => {
    heldNoteNumbersRef.current = portEvent.note.type === 'note-on'
      ? [...heldNoteNumbersRef.current, portEvent.note.noteNumber]
      : heldNoteNumbersRef.current.filter(noteNumber => noteNumber !== portEvent.note.noteNumber)
    setHeldNoteCount(heldNoteNumbersRef.current.length)
    setLastEventReading(`${portEvent.note.type} ${midiNoteNumberToName(portEvent.note.noteNumber)}`)
  })

  useEffect(() => {
    if (isNoteStreamCabled) return
    heldNoteNumbersRef.current = []
    setHeldNoteCount(0)
    setLastEventReading(IDLE_READING)
  }, [isNoteStreamCabled])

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
      listeners: { [EVENT_IN_PORT_ID]: noteStreamListenerRef.current }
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
      const nowSeconds = nowInSeconds()
      const waveform = waveformRef.current
      const meter = meterRef.current
      // An empty hole reads zero, and zero is what `gate/`'s law calls open — so a scope
      // that kept sampling would paint a gate nothing is sending. There is no reading to
      // take at all until a cable is in: the readings say so and the canvases hold
      // nothing.
      if (!isInputCabledRef.current) {
        gateStateRef.current = false
        gateHistoryRef.current = []
        setValue(null)
        setIsGateOpen(null)
        setChannelDecibels(IDLE_CHANNEL_DECIBELS)
        if (scopeRef.current !== null) clearScope(scopeRef.current)
        if (gateTimelineRef.current !== null) clearScope(gateTimelineRef.current)
      } else {
        if (meter !== null) {
          const level = meter.getValue()
          setChannelDecibels(typeof level === 'number' ? [level] : level)
        }
        if (waveform !== null) {
          const samples = waveform.getValue()
          setValue(meanOf(samples))
          // The strip below reads the same in port as a gate, which is all a gate is: the
          // oscilloscope above covers twenty milliseconds, where a gate's length is read in
          // seconds, so the two answer different questions about one voltage.
          const isOpen = isGateOpenAtFullScale(meanOf(samples))
          gateStateRef.current = isOpen
          setIsGateOpen(previous => previous === isOpen ? previous : isOpen)
          if (scopeRef.current !== null) drawScope(scopeRef.current, samples)
        }
        const history = gateHistoryRef.current
        history.push({ atSeconds: nowSeconds, isOpen: gateStateRef.current })
        dropSamplesBeforeWindow(history, nowSeconds)
        if (gateTimelineRef.current !== null) {
          drawGateHistory(gateTimelineRef.current, history, nowSeconds)
        }
      }
      const numericHistory = numericHistoryRef.current
      if (numericValueRef.current === null) numericHistory.length = 0
      else {
        numericHistory.push({ atSeconds: nowSeconds, value: numericValueRef.current })
        dropSamplesBeforeWindow(numericHistory, nowSeconds)
      }
      if (numericTimelineRef.current !== null) {
        const { minimum, maximum } = numericBoundsRef.current
        drawNumericHistory(numericTimelineRef.current, numericHistory, minimum, maximum, nowSeconds)
      }
      frameRequest = requestAnimationFrame(read)
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [])

  return <SynthModule
    {...frameProps}
    title='Scope'
    outBands={[
      { ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }
    ]}
    inPorts={[
      { id: INPUT_PORT_ID, name: 'input', accepts: ['signal'] },
      { id: EVENT_IN_PORT_ID, name: 'events', accepts: ['note-stream'] },
      { id: NUMERIC_IN_PORT_ID, name: 'numeric', accepts: ['numeric'] }
    ]}>
    <ModuleRow>
      <ModuleRowName>value</ModuleRowName>
      <ModuleRowValue>{value === null ? IDLE_READING : value.toFixed(4)}</ModuleRowValue>
    </ModuleRow>
    <ModuleRow rowSpan={WAVEFORM_ROW_SPAN}>
      <canvas
        ref={scopeRef}
        className={c('drawing')}
      />
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName>gate</ModuleRowName>
      <ModuleRowValue>
        {isGateOpen === null ? IDLE_READING : isGateOpen ? 'open' : 'closed'}
      </ModuleRowValue>
      <span className={c('span')}>{`${TIMELINE_WINDOW_SECONDS} s`}</span>
    </ModuleRow>
    <ModuleRow rowSpan={TIMELINE_ROW_SPAN}>
      <canvas
        ref={gateTimelineRef}
        className={c('drawing')}
      />
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName>events</ModuleRowName>
      <ModuleRowValue>
        {heldNoteCount === 0 ? lastEventReading : `${lastEventReading} (${heldNoteCount} held)`}
      </ModuleRowValue>
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName>numeric</ModuleRowName>
      <ModuleRowValue>
        {numericValue === null ? IDLE_READING : numericValue.toFixed(4)}
      </ModuleRowValue>
      <span className={c('span')}>{`${TIMELINE_WINDOW_SECONDS} s`}</span>
    </ModuleRow>
    <ModuleRow rowSpan={TIMELINE_ROW_SPAN}>
      <canvas
        ref={numericTimelineRef}
        className={c('drawing')}
      />
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName
        onClicked={() => setNumericBoundsDisplay(toggledParameterDisplay(numericBoundsDisplay))}>
        min
      </ModuleRowName>
      <ParameterField
        controlScale={NUMERIC_BOUND_SCALE}
        value={numericMinimum}
        showsPositiveSign
        display={numericBoundsDisplay}
        unsetSliderValue={DEFAULT_NUMERIC_MIN}
        onChanged={value => setNumericMinimum(value ?? DEFAULT_NUMERIC_MIN)}
      />
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName
        onClicked={() => setNumericBoundsDisplay(toggledParameterDisplay(numericBoundsDisplay))}>
        max
      </ModuleRowName>
      <ParameterField
        controlScale={NUMERIC_BOUND_SCALE}
        value={numericMaximum}
        showsPositiveSign
        display={numericBoundsDisplay}
        unsetSliderValue={DEFAULT_NUMERIC_MAX}
        onChanged={value => setNumericMaximum(value ?? DEFAULT_NUMERIC_MAX)}
      />
    </ModuleRow>
    <ModuleRow>
      <ModuleRowName>level</ModuleRowName>
      <LevelMeter
        channelDecibels={channelDecibels}
        minDecibels={MIN_STRIP_VOLUME_DECIBELS}
        maxDecibels={MAX_STRIP_VOLUME_DECIBELS}
      />
    </ModuleRow>
  </SynthModule>
}
