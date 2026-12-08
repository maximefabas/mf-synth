import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  audioContextState,
  type ControlJack,
  createControlJack,
  createCurveControlJack,
  registerModuleAudio,
  unregisterModuleAudio
} from './index.js'
import {
  type ControlScale,
  controlCurveOf,
  valueAtFullScale
} from '../control-scale/index.js'

export const MIN_STRIP_VOLUME_DECIBELS = -60
export const MAX_STRIP_VOLUME_DECIBELS = 6
export const DEFAULT_STRIP_VOLUME_DECIBELS = 0

export const MIN_STRIP_PAN = -1
export const MAX_STRIP_PAN = 1
export const STRIP_PAN_STEP = 0.01

export const MIN_BALANCE = -1
export const MAX_BALANCE = 1
export const BALANCE_STEP = 0.01
export const DEFAULT_BALANCE = 0

export const MAIN_INPUT_PORT_ID = 'input'
export const PAN_PORT_ID = 'pan'
export const BALANCE_PORT_ID = 'balance'

export const PAN_SCALE: ControlScale = {
  min: MIN_STRIP_PAN,
  max: MAX_STRIP_PAN,
  curve: 'linear',
  step: STRIP_PAN_STEP,
  unit: 'L..R'
}

export const BALANCE_SCALE: ControlScale = {
  min: MIN_BALANCE,
  max: MAX_BALANCE,
  curve: 'linear',
  step: BALANCE_STEP,
  unit: 'L..R'
}

/** The two laws a balance is, and the reason it cannot be one `ControlScale`: turning
 * right leaves the right side alone and takes the left one down, so each gain reads the
 * same figure through a different curve. One function per side, read by both the number
 * written to the gain and the shaper curve a cable goes through. */
function leftGainAtBalance (balance: number): number {
  return balance <= 0 ? 1 : 1 - balance
}

function rightGainAtBalance (balance: number): number {
  return balance >= 0 ? 1 : 1 + balance
}

export type StripSettings = {
  volumeDecibels: number
  pan: number | null
  isPanDriven: boolean
  isMuted: boolean
}

export type StripReading = {
  /** Left then right. Tone's `Meter` reads the left channel alone unless told
   * otherwise, which makes a hard-panned signal look like silence. */
  channelDecibels: number[]
  contextState: AudioContextState
}

export const METER_CHANNEL_COUNT = 2

type Options = StripSettings & {
  moduleId: string
  /** The master is the one strip whose output leaves the patch, so it is the one that
   * reaches `Tone.getDestination()` rather than an out port. */
  reachesDestination: boolean
  outPortId?: string
}

/** Web Audio analysis is pull-based — there is no event saying the level moved — so the
 * meter is read once a frame and the reading becomes state. */
export function useChannelStrip (options: Options): StripReading {
  const {
    moduleId,
    reachesDestination,
    outPortId,
    volumeDecibels,
    pan,
    isPanDriven,
    isMuted
  } = options
  const channelRef = useRef<Tone.Channel | null>(null)
  const panJackRef = useRef<ControlJack | null>(null)
  const [reading, setReading] = useState<StripReading>({
    channelDecibels: Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS),
    contextState: audioContextState()
  })

  useEffect(() => {
    const channel = new Tone.Channel({ volume: DEFAULT_STRIP_VOLUME_DECIBELS, pan: 0 })
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    channel.connect(meter)
    if (reachesDestination) channel.connect(Tone.getDestination())
    const panJack = createControlJack(PAN_SCALE)
    panJack.gate.connect(channel.pan)
    channelRef.current = channel
    panJackRef.current = panJack
    registerModuleAudio(moduleId, {
      outputs: outPortId === undefined ? {} : { [outPortId]: channel },
      inputs: { [MAIN_INPUT_PORT_ID]: channel, [PAN_PORT_ID]: panJack.input }
    })

    let frameRequest = requestAnimationFrame(function read (): void {
      const level = meter.getValue()
      setReading({
        channelDecibels: typeof level === 'number' ? [level] : level,
        contextState: audioContextState()
      })
      frameRequest = requestAnimationFrame(read)
    })

    return () => {
      cancelAnimationFrame(frameRequest)
      unregisterModuleAudio(moduleId)
      panJack.dispose()
      channel.dispose()
      meter.dispose()
      channelRef.current = null
      panJackRef.current = null
    }
  }, [moduleId, reachesDestination, outPortId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  useEffect(() => {
    const channel = channelRef.current
    const panJack = panJackRef.current
    if (channel === null || panJack === null) return
    channel.volume.value = volumeDecibels
    panJack.gate.gain.value = isPanDriven ? 1 : 0
    channel.pan.value = isPanDriven ? 0 : (pan ?? 0)
    channel.mute = isMuted
  }, [volumeDecibels, isPanDriven, pan, isMuted])

  return reading
}

/** A balance is not a pan. A `StereoPannerNode` fed a stereo signal *moves* it — at hard
 * right its output R is L+R and its L is silence — so a master panner would erase
 * whatever the channels below it had placed. A balance instead attenuates the opposite
 * side and leaves the image where it is, which is what the knob on a desk's master does.
 *
 * The `Channel` at the head of the chain is pinned centre and is there for its volume,
 * its mute, and for making a mono source stereo before it is split in two. */
export function useMasterStrip (options: {
  moduleId: string
  volumeDecibels: number
  balance: number
  isBalanceDriven: boolean
  isMuted: boolean
}): StripReading {
  const { moduleId, volumeDecibels, balance, isBalanceDriven, isMuted } = options
  const channelRef = useRef<Tone.Channel | null>(null)
  const sideGainsRef = useRef<{ left: Tone.Gain, right: Tone.Gain } | null>(null)
  const balanceJacksRef = useRef<{ input: Tone.Gain, left: ControlJack, right: ControlJack } | null>(null)
  const [reading, setReading] = useState<StripReading>({
    channelDecibels: Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS),
    contextState: audioContextState()
  })

  useEffect(() => {
    const channel = new Tone.Channel({ volume: DEFAULT_STRIP_VOLUME_DECIBELS, pan: 0 })
    const split = new Tone.Split({ channels: METER_CHANNEL_COUNT })
    const left = new Tone.Gain(1)
    const right = new Tone.Gain(1)
    const merge = new Tone.Merge({ channels: METER_CHANNEL_COUNT })
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    channel.connect(split)
    split.connect(left, 0, 0)
    split.connect(right, 1, 0)
    left.connect(merge, 0, 0)
    right.connect(merge, 0, 1)
    merge.connect(meter)
    merge.connect(Tone.getDestination())
    // One jack, two conversions: the hole fans out to a shaper per side, each carrying
    // that side's law, so a single cable moves both gains the way the knob does.
    const balanceInput = new Tone.Gain(1)
    const leftBalanceJack = createCurveControlJack(controlCurveOf(fullScaleValue =>
      leftGainAtBalance(valueAtFullScale(BALANCE_SCALE, fullScaleValue))))
    const rightBalanceJack = createCurveControlJack(controlCurveOf(fullScaleValue =>
      rightGainAtBalance(valueAtFullScale(BALANCE_SCALE, fullScaleValue))))
    balanceInput.connect(leftBalanceJack.input)
    balanceInput.connect(rightBalanceJack.input)
    leftBalanceJack.gate.connect(left.gain)
    rightBalanceJack.gate.connect(right.gain)
    channelRef.current = channel
    sideGainsRef.current = { left, right }
    balanceJacksRef.current = { input: balanceInput, left: leftBalanceJack, right: rightBalanceJack }
    registerModuleAudio(moduleId, {
      outputs: {},
      inputs: { [MAIN_INPUT_PORT_ID]: channel, [BALANCE_PORT_ID]: balanceInput }
    })

    let frameRequest = requestAnimationFrame(function read (): void {
      const level = meter.getValue()
      setReading({
        channelDecibels: typeof level === 'number' ? [level] : level,
        contextState: audioContextState()
      })
      frameRequest = requestAnimationFrame(read)
    })

    return () => {
      cancelAnimationFrame(frameRequest)
      unregisterModuleAudio(moduleId)
      leftBalanceJack.dispose()
      rightBalanceJack.dispose()
      balanceInput.dispose()
      channel.dispose()
      split.dispose()
      left.dispose()
      right.dispose()
      merge.dispose()
      meter.dispose()
      channelRef.current = null
      sideGainsRef.current = null
      balanceJacksRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // gains: the two jacks open together and both sides go to zero, or the reverse.
  useEffect(() => {
    const channel = channelRef.current
    const sideGains = sideGainsRef.current
    const balanceJacks = balanceJacksRef.current
    if (channel === null || sideGains === null || balanceJacks === null) return
    channel.volume.value = volumeDecibels
    channel.mute = isMuted
    balanceJacks.left.gate.gain.value = isBalanceDriven ? 1 : 0
    balanceJacks.right.gate.gain.value = isBalanceDriven ? 1 : 0
    sideGains.left.gain.value = isBalanceDriven ? 0 : leftGainAtBalance(balance)
    sideGains.right.gain.value = isBalanceDriven ? 0 : rightGainAtBalance(balance)
  }, [volumeDecibels, balance, isBalanceDriven, isMuted])

  return reading
}
