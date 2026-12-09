import { type JSX, type RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import * as Tone from 'tone'
import {
  type ControlJack,
  createControlJack,
  createSampledControlJack,
  type SampledControlJack,
  useDrivenChoice,
  useDrivenControlValue
} from '../../audio/index.js'
import { ChoiceField } from '../ChoiceField/index.js'
import {
  type ParameterDisplay,
  ParameterField,
  toggledParameterDisplay
} from '../ParameterField/index.js'
import {
  ControlPort,
  ModuleRow,
  ModuleRowName
} from '../SynthModule/index.js'
import { OSCILLATOR_FREQUENCY_SCALE } from '../../synth/index.js'
import { useLoadedModuleSettings } from '../../patch/index.js'
import { type ControlScale } from '../../control-scale/index.js'

export const CUTOFF_PORT_ID = 'cutoff'
const RESONANCE_PORT_ID = 'resonance'
const TYPE_PORT_ID = 'type'
const SLOPE_PORT_ID = 'slope'

/** **The oscillator's own ten octaves**, so a keyboard's pitch cable lands on the cutoff
 * at the very frequency of the note it plays — key tracking with nothing in between. */
export const CUTOFF_SCALE: ControlScale = OSCILLATOR_FREQUENCY_SCALE

const DEFAULT_CUTOFF_HERTZ = 2000

/** Exponential, since a resonance is heard by the ratio it climbs by: the low end is a
 * gentle slope and the top whistles. */
const RESONANCE_SCALE: ControlScale = {
  min: 0.1,
  max: 30,
  curve: 'exponential',
  step: 0.1
}

const DEFAULT_RESONANCE = 1

/** The four that cut: the shelves, the peak and the allpass shape a sound rather than
 * filter it, and belong to an EQ. */
const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'notch'] as const

type FilterTypeChoice = (typeof FILTER_TYPES)[number]

function isFilterTypeChoice (value: string): value is FilterTypeChoice {
  return (FILTER_TYPES as readonly string[]).includes(value)
}

const DEFAULT_FILTER_TYPE: FilterTypeChoice = 'lowpass'

/** Tone cascades one biquad per twelve decibels, so the slope is how many it stacks. */
const SLOPES = ['-12', '-24', '-48', '-96'] as const

type SlopeChoice = (typeof SLOPES)[number]

function isSlopeChoice (value: string): value is SlopeChoice {
  return (SLOPES as readonly string[]).includes(value)
}

const DEFAULT_SLOPE: SlopeChoice = '-24'

function slopeLabel (slope: string): string {
  return `${slope} dB/oct`
}

export type FilterSettings = {
  cutoffHertz: number
  resonance: number
  filterType: FilterTypeChoice
  slope: SlopeChoice
}

export function createFilter (): Tone.Filter {
  return new Tone.Filter({
    frequency: DEFAULT_CUTOFF_HERTZ,
    Q: DEFAULT_RESONANCE,
    type: DEFAULT_FILTER_TYPE,
    rolloff: Number(DEFAULT_SLOPE) as Tone.FilterRollOff
  })
}

export type FilterParameterJacks = {
  /** Under their port ids, for the module to register beside its own. */
  inputs: Record<string, Tone.ToneAudioNode>
  cutoff: ControlJack
  /** One per filter, between the shared cutoff jack and that filter's `frequency` —
   * what lets a voice with a cutoff cable of its own stop hearing the shared one. */
  cutoffBranches: Tone.Gain[]
  resonance: ControlJack
  dispose: () => void
}

/** **One set of jacks however many filters there are**: the cutoff fans out through a
 * branch per filter, the resonance reaches every `Q`, and the type and the slope are read
 * once for all of them. Built in the module's own effect, beside the filters it reaches. */
export function createFilterParameterJacks (filters: Tone.Filter[]): FilterParameterJacks {
  const cutoffJack = createControlJack(CUTOFF_SCALE)
  const cutoffBranches = filters.map(filter => {
    const branch = new Tone.Gain(1)
    cutoffJack.gate.connect(branch)
    branch.connect(filter.frequency)
    return branch
  })
  const resonanceJack = createControlJack(RESONANCE_SCALE)
  filters.forEach(filter => resonanceJack.gate.connect(filter.Q))
  const sampledJacks: Record<string, SampledControlJack> = {
    [TYPE_PORT_ID]: createSampledControlJack(),
    [SLOPE_PORT_ID]: createSampledControlJack()
  }
  return {
    inputs: {
      [CUTOFF_PORT_ID]: cutoffJack.input,
      [RESONANCE_PORT_ID]: resonanceJack.input,
      ...Object.fromEntries(Object.entries(sampledJacks)
        .map(([portId, sampledJack]) => [portId, sampledJack.input]))
    },
    cutoff: cutoffJack,
    cutoffBranches,
    resonance: resonanceJack,
    dispose: () => {
      cutoffJack.dispose()
      cutoffBranches.forEach(branch => branch.dispose())
      resonanceJack.dispose()
      Object.values(sampledJacks).forEach(sampledJack => sampledJack.dispose())
    }
  }
}

type Options = {
  moduleId: string
  isPortDriven: (portId: string) => boolean
  filtersRef: RefObject<Tone.Filter[]>
  jacksRef: RefObject<FilterParameterJacks | null>
  /** Per filter, whether a cutoff cable of its own sets it — in which case neither the
   * shared control nor the shared jack reaches it. */
  filtersWithOwnCutoff: boolean[]
}

/** **What a `VCF` and a `Poly VCF` share, written once**: cutoff, resonance, type and
 * slope, with their jacks. Called after the module's own effect, so the filters and jacks
 * it reaches through the refs already exist. */
export function useFilterParameters ({
  moduleId,
  isPortDriven,
  filtersRef,
  jacksRef,
  filtersWithOwnCutoff
}: Options): { settings: FilterSettings, rows: JSX.Element } {
  const loaded = useLoadedModuleSettings<FilterSettings>(moduleId)
  const [cutoffHertz, setCutoffHertz] = useState(loaded?.cutoffHertz ?? DEFAULT_CUTOFF_HERTZ)
  const [resonance, setResonance] = useState(loaded?.resonance ?? DEFAULT_RESONANCE)
  const [filterType, setFilterType] = useState(loaded?.filterType ?? DEFAULT_FILTER_TYPE)
  const [slope, setSlope] = useState(loaded?.slope ?? DEFAULT_SLOPE)
  const [cutoffDisplay, setCutoffDisplay] = useState<ParameterDisplay>('range')
  const [resonanceDisplay, setResonanceDisplay] = useState<ParameterDisplay>('range')

  const isCutoffDriven = isPortDriven(CUTOFF_PORT_ID)
  const isResonanceDriven = isPortDriven(RESONANCE_PORT_ID)
  const isTypeDriven = isPortDriven(TYPE_PORT_ID)
  const isSlopeDriven = isPortDriven(SLOPE_PORT_ID)
  const drivenCutoff = useDrivenControlValue(moduleId, CUTOFF_PORT_ID, CUTOFF_SCALE, isCutoffDriven)
  const drivenResonance = useDrivenControlValue(moduleId, RESONANCE_PORT_ID, RESONANCE_SCALE, isResonanceDriven)
  const drivenFilterType = useDrivenChoice(moduleId, TYPE_PORT_ID, FILTER_TYPES, isTypeDriven)
  const drivenSlope = useDrivenChoice(moduleId, SLOPE_PORT_ID, SLOPES, isSlopeDriven)

  // A cable and a control are the same quantity, so only one of them ever reaches a
  // filter's cutoff: its own cable first, then the shared jack, then the control.
  const filtersWithOwnCutoffKey = filtersWithOwnCutoff.map(hasOwnCutoff => hasOwnCutoff ? '1' : '0').join('')
  useEffect(() => {
    const jacks = jacksRef.current
    if (jacks === null) return
    jacks.cutoff.gate.gain.value = isCutoffDriven ? 1 : 0
    filtersRef.current?.forEach((filter, filterIndex) => {
      const hasOwnCutoff = filtersWithOwnCutoffKey[filterIndex] === '1'
      const branch = jacks.cutoffBranches[filterIndex]
      if (branch !== undefined) branch.gain.value = hasOwnCutoff ? 0 : 1
      filter.frequency.value = hasOwnCutoff || isCutoffDriven ? 0 : cutoffHertz
    })
  }, [isCutoffDriven, cutoffHertz, filtersWithOwnCutoffKey])

  useEffect(() => {
    const jacks = jacksRef.current
    if (jacks === null) return
    jacks.resonance.gate.gain.value = isResonanceDriven ? 1 : 0
    filtersRef.current?.forEach(filter => {
      filter.Q.value = isResonanceDriven ? 0 : resonance
    })
  }, [isResonanceDriven, resonance, filtersWithOwnCutoffKey])

  // The slope rebuilds Tone's cascade, so it is written only when it actually moves.
  const filterTypeInUse = drivenFilterType ?? filterType
  const slopeInUse = drivenSlope ?? slope
  useEffect(() => {
    const rolloff = Number(slopeInUse) as Tone.FilterRollOff
    filtersRef.current?.forEach(filter => {
      if (filter.rolloff !== rolloff) filter.rolloff = rolloff
      filter.type = filterTypeInUse
    })
  }, [filterTypeInUse, slopeInUse, filtersWithOwnCutoffKey])

  const rows = <>
    <ModuleRow>
      <ControlPort portId={TYPE_PORT_ID} accepts={['signal']} />
      <ModuleRowName>type</ModuleRowName>
      <ChoiceField
        value={filterType}
        options={FILTER_TYPES}
        isDriven={isTypeDriven}
        drivenValue={drivenFilterType}
        onChanged={chosen => { if (isFilterTypeChoice(chosen)) setFilterType(chosen) }}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={SLOPE_PORT_ID} accepts={['signal']} />
      <ModuleRowName>slope</ModuleRowName>
      <ChoiceField
        value={slope}
        options={SLOPES}
        labelOf={slopeLabel}
        isDriven={isSlopeDriven}
        drivenValue={drivenSlope}
        onChanged={chosen => { if (isSlopeChoice(chosen)) setSlope(chosen) }}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={CUTOFF_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setCutoffDisplay(toggledParameterDisplay(cutoffDisplay))}>
        cutoff
      </ModuleRowName>
      <ParameterField
        controlScale={CUTOFF_SCALE}
        value={cutoffHertz}
        display={cutoffDisplay}
        drivenValue={drivenCutoff}
        unsetSliderValue={DEFAULT_CUTOFF_HERTZ}
        onChanged={value => setCutoffHertz(value ?? DEFAULT_CUTOFF_HERTZ)}
      />
    </ModuleRow>
    <ModuleRow>
      <ControlPort portId={RESONANCE_PORT_ID} accepts={['signal']} />
      <ModuleRowName onClicked={() => setResonanceDisplay(toggledParameterDisplay(resonanceDisplay))}>
        resonance
      </ModuleRowName>
      <ParameterField
        controlScale={RESONANCE_SCALE}
        value={resonance}
        display={resonanceDisplay}
        drivenValue={drivenResonance}
        unsetSliderValue={DEFAULT_RESONANCE}
        onChanged={value => setResonance(value ?? DEFAULT_RESONANCE)}
      />
    </ModuleRow>
  </>

  return {
    settings: { cutoffHertz, resonance, filterType, slope },
    rows
  }
}
