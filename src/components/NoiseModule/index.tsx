import { type JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  createSampledControlJack,
  registerModuleAudio,
  unregisterModuleAudio,
  useDrivenChoice
} from '../../audio/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import {
  ControlPort,
  type ModuleFrameProps,
  ModuleRow,
  ModuleRowName,
  SynthModule
} from '../SynthModule/index.js'
import { OUTPUT_PORT_ID, OUTPUT_PORT_NAME } from '../../synth/index.js'
import { useLoadedModuleSettings, useModuleSettingsReader } from '../../patch/index.js'

const TYPE_PORT_ID = 'type'

/** Brightest first: white is flat, pink falls three decibels an octave, brown six. */
const NOISE_TYPES = ['white', 'pink', 'brown'] as const

type NoiseTypeChoice = (typeof NOISE_TYPES)[number]

function isNoiseTypeChoice (value: string): value is NoiseTypeChoice {
  return (NOISE_TYPES as readonly string[]).includes(value)
}

const DEFAULT_NOISE_TYPE: NoiseTypeChoice = 'white'

type Settings = {
  noiseType: NoiseTypeChoice
}

/** A source with no pitch: every frequency at once, weighted by its colour. It runs from
 * the moment it is placed, as an oscillator does, and what it is worth downstream is a
 * `VCA`'s business. Through a filter it is wind and breath, through an envelope a drum,
 * and into a sample and hold a random voltage. */
export function NoiseModule (frameProps: ModuleFrameProps): JSX.Element {
  const loaded = useLoadedModuleSettings<Settings>(frameProps.moduleId)
  const [noiseType, setNoiseType] = useState(loaded?.noiseType ?? DEFAULT_NOISE_TYPE)
  const noiseRef = useRef<Tone.Noise | null>(null)
  const { moduleId } = frameProps
  const isTypeDriven = frameProps.isPortDriven(TYPE_PORT_ID)
  const drivenNoiseType = useDrivenChoice(moduleId, TYPE_PORT_ID, NOISE_TYPES, isTypeDriven)

  useEffect(() => {
    const noise = new Tone.Noise({ type: DEFAULT_NOISE_TYPE })
    noise.start()
    const typeJack = createSampledControlJack()
    noiseRef.current = noise
    registerModuleAudio(moduleId, {
      outputs: { [OUTPUT_PORT_ID]: noise },
      inputs: { [TYPE_PORT_ID]: typeJack.input }
    })
    return () => {
      unregisterModuleAudio(moduleId)
      typeJack.dispose()
      noise.dispose()
      noiseRef.current = null
    }
  }, [moduleId])

  const noiseTypeInUse = drivenNoiseType ?? noiseType
  useEffect(() => {
    const noise = noiseRef.current
    if (noise !== null) noise.type = noiseTypeInUse
  }, [noiseTypeInUse])

  useModuleSettingsReader<Settings>(moduleId, { noiseType })

  return <SynthModule
    {...frameProps}
    title='Noise'
    outBands={[{ ports: [{ id: OUTPUT_PORT_ID, name: OUTPUT_PORT_NAME, signalKind: 'signal' }] }]}
    inPorts={[]}>
    <ModuleRow>
      <ControlPort portId={TYPE_PORT_ID} accepts={['signal']} />
      <ModuleRowName>type</ModuleRowName>
      <ChoiceField
        value={noiseType}
        options={NOISE_TYPES}
        isDriven={isTypeDriven}
        drivenValue={drivenNoiseType}
        onChanged={chosen => { if (isNoiseTypeChoice(chosen)) setNoiseType(chosen) }}
      />
    </ModuleRow>
  </SynthModule>
}
