import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  audioContextState,
  type ControlJack,
  createControlJack,
  createCurveControlJack,
  createSampledControlJack,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenPortValue
} from './index.js'
import {
  type ControlScale,
  controlCurveOf,
  valueAtFullScale
} from '../control-scale/index.js'
import { isGateOpenAtFullScale } from '../gate/index.js'

export const MIN_STRIP_VOLUME_DECIBELS = -60
export const MAX_STRIP_VOLUME_DECIBELS = 6
export const DEFAULT_STRIP_VOLUME_DECIBELS = 0

/** **A master opens twelve decibels down where a channel opens at unity**, because
 * everything the board makes sums here: the opening position leaves room above it
 * rather than putting the first cable plugged in at the ceiling. */
export const DEFAULT_MASTER_VOLUME_DECIBELS = -12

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
export const VOLUME_PORT_ID = 'volume'

/** **A mute takes a voltage, read by the gate law**: zero and above mutes, below zero
 * lets the signal through. It has no `Param` behind it, so its jack is a sampled one. */
export const MUTE_PORT_ID = 'mute'

/** Whether a cable into a strip's mute is muting it, or `null` while the hole is empty. */
export function useDrivenMute (moduleId: string, isDriven: boolean): boolean | null {
  const fullScaleValue = useDrivenPortValue(moduleId, MUTE_PORT_ID, isDriven)
  return fullScaleValue === null ? null : isGateOpenAtFullScale(fullScaleValue)
}

export const STRIP_VOLUME_SCALE: ControlScale = {
  min: MIN_STRIP_VOLUME_DECIBELS,
  max: MAX_STRIP_VOLUME_DECIBELS,
  curve: 'linear',
  step: 1,
  unit: 'dB'
}

/** **A volume is a gain stage of its own here, and not the `Channel`'s own volume.**
 * Tone's is a `Param<'decibels'>`: setting it converts, but the parameter a cable reaches
 * is the raw `GainNode.gain` underneath, so a shaper summing decibels into it would be
 * summing them into a linear gain. And Tone spells mute as `volume.value === -Infinity`,
 * which is exactly the value that would zero a decibel parameter — so driving one would
 * read as muted and be undone the next time `mute` was touched.
 *
 * A plain `Gain` has neither problem: its parameter is linear, its zero is silence, and
 * the decibels the slider reads are converted on the way in — by this curve for a cable,
 * by `dbToGain` for the control. */
function createVolumeControlJack (): ControlJack {
  return createCurveControlJack(controlCurveOf(fullScaleValue =>
    Tone.dbToGain(valueAtFullScale(STRIP_VOLUME_SCALE, fullScaleValue))))
}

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
  isVolumeDriven: boolean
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
    isVolumeDriven,
    pan,
    isPanDriven,
    isMuted
  } = options
  const channelRef = useRef<Tone.Channel | null>(null)
  const volumeGainRef = useRef<Tone.Gain | null>(null)
  const panJackRef = useRef<ControlJack | null>(null)
  const volumeJackRef = useRef<ControlJack | null>(null)
  const [reading, setReading] = useState<StripReading>({
    channelDecibels: Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS),
    contextState: audioContextState()
  })

  useEffect(() => {
    const channel = new Tone.Channel({ volume: DEFAULT_STRIP_VOLUME_DECIBELS, pan: 0 })
    const volumeGain = new Tone.Gain(Tone.dbToGain(DEFAULT_STRIP_VOLUME_DECIBELS))
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    channel.connect(volumeGain)
    volumeGain.connect(meter)
    if (reachesDestination) volumeGain.connect(Tone.getDestination())
    const panJack = createControlJack(PAN_SCALE)
    panJack.gate.connect(channel.pan)
    const volumeJack = createVolumeControlJack()
    volumeJack.gate.connect(volumeGain.gain)
    const muteJack = createSampledControlJack()
    channelRef.current = channel
    volumeGainRef.current = volumeGain
    panJackRef.current = panJack
    volumeJackRef.current = volumeJack
    registerModuleAudio(moduleId, {
      outputs: outPortId === undefined ? {} : { [outPortId]: volumeGain },
      inputs: {
        [MAIN_INPUT_PORT_ID]: channel,
        [PAN_PORT_ID]: panJack.input,
        [VOLUME_PORT_ID]: volumeJack.input,
        [MUTE_PORT_ID]: muteJack.input
      }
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
      volumeJack.dispose()
      muteJack.dispose()
      channel.dispose()
      volumeGain.dispose()
      meter.dispose()
      channelRef.current = null
      volumeGainRef.current = null
      panJackRef.current = null
      volumeJackRef.current = null
    }
  }, [moduleId, reachesDestination, outPortId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // parameter: the jack opens and the control's own value goes to zero, or the reverse.
  useEffect(() => {
    const channel = channelRef.current
    const volumeGain = volumeGainRef.current
    const panJack = panJackRef.current
    const volumeJack = volumeJackRef.current
    if (channel === null || volumeGain === null || panJack === null || volumeJack === null) return
    panJack.gate.gain.value = isPanDriven ? 1 : 0
    channel.pan.value = isPanDriven ? 0 : (pan ?? 0)
    volumeJack.gate.gain.value = isVolumeDriven ? 1 : 0
    volumeGain.gain.value = isVolumeDriven ? 0 : Tone.dbToGain(volumeDecibels)
    channel.mute = isMuted
  }, [volumeDecibels, isVolumeDriven, isPanDriven, pan, isMuted])

  return reading
}

/** A balance is not a pan. A `StereoPannerNode` fed a stereo signal *moves* it — at hard
 * right its output R is L+R and its L is silence — so a master panner would erase
 * whatever the channels below it had placed. A balance instead attenuates the opposite
 * side and leaves the image where it is, which is what the knob on a desk's master does.
 *
 * The `Channel` at the head of the chain is pinned centre and is there for its mute and
 * for making a mono source stereo before it is split in two; the volume is the gain stage
 * behind it. */
export function useMasterStrip (options: {
  moduleId: string
  volumeDecibels: number
  isVolumeDriven: boolean
  balance: number
  isBalanceDriven: boolean
  isMuted: boolean
}): StripReading {
  const { moduleId, volumeDecibels, isVolumeDriven, balance, isBalanceDriven, isMuted } = options
  const channelRef = useRef<Tone.Channel | null>(null)
  const volumeGainRef = useRef<Tone.Gain | null>(null)
  const volumeJackRef = useRef<ControlJack | null>(null)
  const sideGainsRef = useRef<{ left: Tone.Gain, right: Tone.Gain } | null>(null)
  const balanceJacksRef = useRef<{ input: Tone.Gain, left: ControlJack, right: ControlJack } | null>(null)
  const [reading, setReading] = useState<StripReading>({
    channelDecibels: Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS),
    contextState: audioContextState()
  })

  useEffect(() => {
    const channel = new Tone.Channel({ volume: DEFAULT_MASTER_VOLUME_DECIBELS, pan: 0 })
    const volumeGain = new Tone.Gain(Tone.dbToGain(DEFAULT_MASTER_VOLUME_DECIBELS))
    const split = new Tone.Split({ channels: METER_CHANNEL_COUNT })
    const left = new Tone.Gain(1)
    const right = new Tone.Gain(1)
    const merge = new Tone.Merge({ channels: METER_CHANNEL_COUNT })
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    channel.connect(volumeGain)
    volumeGain.connect(split)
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
    const volumeJack = createVolumeControlJack()
    volumeJack.gate.connect(volumeGain.gain)
    const muteJack = createSampledControlJack()
    channelRef.current = channel
    volumeGainRef.current = volumeGain
    volumeJackRef.current = volumeJack
    sideGainsRef.current = { left, right }
    balanceJacksRef.current = { input: balanceInput, left: leftBalanceJack, right: rightBalanceJack }
    registerModuleAudio(moduleId, {
      outputs: {},
      inputs: {
        [MAIN_INPUT_PORT_ID]: channel,
        [BALANCE_PORT_ID]: balanceInput,
        [VOLUME_PORT_ID]: volumeJack.input,
        [MUTE_PORT_ID]: muteJack.input
      }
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
      volumeJack.dispose()
      muteJack.dispose()
      channel.dispose()
      volumeGain.dispose()
      split.dispose()
      left.dispose()
      right.dispose()
      merge.dispose()
      meter.dispose()
      channelRef.current = null
      volumeGainRef.current = null
      volumeJackRef.current = null
      sideGainsRef.current = null
      balanceJacksRef.current = null
    }
  }, [moduleId])

  // A cable and a control are the same quantity, so only one of them ever reaches the
  // gains: the two jacks open together and both sides go to zero, or the reverse.
  useEffect(() => {
    const channel = channelRef.current
    const volumeGain = volumeGainRef.current
    const volumeJack = volumeJackRef.current
    const sideGains = sideGainsRef.current
    const balanceJacks = balanceJacksRef.current
    if (channel === null
      || volumeGain === null
      || volumeJack === null
      || sideGains === null
      || balanceJacks === null) return
    channel.mute = isMuted
    volumeJack.gate.gain.value = isVolumeDriven ? 1 : 0
    volumeGain.gain.value = isVolumeDriven ? 0 : Tone.dbToGain(volumeDecibels)
    balanceJacks.left.gate.gain.value = isBalanceDriven ? 1 : 0
    balanceJacks.right.gate.gain.value = isBalanceDriven ? 1 : 0
    sideGains.left.gain.value = isBalanceDriven ? 0 : leftGainAtBalance(balance)
    sideGains.right.gain.value = isBalanceDriven ? 0 : rightGainAtBalance(balance)
  }, [volumeDecibels, isVolumeDriven, balance, isBalanceDriven, isMuted])

  return reading
}
