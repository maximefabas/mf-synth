import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import { audioContextState, registerModuleAudio, unregisterModuleAudio } from './index.js'

export const MIN_STRIP_VOLUME_DECIBELS = -60
export const MAX_STRIP_VOLUME_DECIBELS = 6
export const DEFAULT_STRIP_VOLUME_DECIBELS = 0

export const MIN_STRIP_PAN = -1
export const MAX_STRIP_PAN = 1
export const STRIP_PAN_STEP = 0.01

export const MAIN_INPUT_PORT_ID = 'input'
export const PAN_PORT_ID = 'pan'

export type StripSettings = {
  volumeDecibels: number
  pan: number | null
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
    isMuted
  } = options
  const channelRef = useRef<Tone.Channel | null>(null)
  const [reading, setReading] = useState<StripReading>({
    channelDecibels: Array.from({ length: METER_CHANNEL_COUNT }, () => MIN_STRIP_VOLUME_DECIBELS),
    contextState: audioContextState()
  })

  useEffect(() => {
    const channel = new Tone.Channel({ volume: DEFAULT_STRIP_VOLUME_DECIBELS, pan: 0 })
    const meter = new Tone.Meter({ normalRange: false, channelCount: METER_CHANNEL_COUNT })
    channel.connect(meter)
    if (reachesDestination) channel.connect(Tone.getDestination())
    channelRef.current = channel
    registerModuleAudio(moduleId, {
      outputs: outPortId === undefined ? {} : { [outPortId]: channel },
      inputs: { [MAIN_INPUT_PORT_ID]: channel, [PAN_PORT_ID]: channel.pan }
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
      channel.dispose()
      meter.dispose()
      channelRef.current = null
    }
  }, [moduleId, reachesDestination, outPortId])

  useEffect(() => {
    const channel = channelRef.current
    if (channel === null) return
    channel.volume.value = volumeDecibels
    channel.pan.value = pan ?? 0
    channel.mute = isMuted
  }, [volumeDecibels, pan, isMuted])

  return reading
}
