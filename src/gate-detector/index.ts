import {
  GATE_DETECTOR_PROCESSOR_NAME,
  type GateCrossing,
  isGateOpenAtFullScale,
  MINIMUM_GATE_HOLD_SECONDS
} from '../gate/index.js'

/** **This file is its own bundle and runs in the audio thread**, not in the page: it is
 * an entry point of its own in `scripts/build-src`, loaded by `audio/`'s
 * `createGateJack` through `addAudioWorkletModule`, and nothing in `src/` imports it.
 *
 * `AudioWorkletGlobalScope` is not in TypeScript's DOM library, so the three globals it
 * provides are declared here rather than installed as a dependency. */
declare const sampleRate: number
declare const currentFrame: number

declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort
}

declare function registerProcessor (
  name: string,
  processorConstructor: new () => AudioWorkletProcessor
): void

/** **Why a worklet rather than a reading once a frame.** A gate's whole substance is
 * *when*, and `requestAnimationFrame` can only say which frame it happened in — 16
 * milliseconds of slack, different for every note, which is heard as a loose attack.
 * Here the voltage is examined sample by sample in the audio thread, so the crossing is
 * found exactly and its own timestamp travels with it.
 *
 * **A level has to hold to count.** A candidate that returns to the settled state before
 * `MINIMUM_GATE_HOLD_SECONDS` is dropped and nothing is posted, which is both the
 * debounce an audio-rate cable needs and the reason a retrigger dip has a minimum
 * length. */
class GateDetectorProcessor extends AudioWorkletProcessor {
  private isOpen = false
  private candidateSinceFrame: number | null = null

  process (inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0]
    if (channel === undefined) return true
    const holdFrames = MINIMUM_GATE_HOLD_SECONDS * sampleRate
    for (let frameIndex = 0; frameIndex < channel.length; frameIndex += 1) {
      const isOpenNow = isGateOpenAtFullScale(channel[frameIndex] ?? 0)
      if (isOpenNow === this.isOpen) {
        this.candidateSinceFrame = null
        continue
      }
      const atFrame = currentFrame + frameIndex
      if (this.candidateSinceFrame === null) {
        this.candidateSinceFrame = atFrame
        continue
      }
      if (atFrame - this.candidateSinceFrame < holdFrames) continue
      const crossing: GateCrossing = {
        isOpen: isOpenNow,
        atSeconds: this.candidateSinceFrame / sampleRate
      }
      this.isOpen = isOpenNow
      this.candidateSinceFrame = null
      this.port.postMessage(crossing)
    }
    return true
  }
}

registerProcessor(GATE_DETECTOR_PROCESSOR_NAME, GateDetectorProcessor)
