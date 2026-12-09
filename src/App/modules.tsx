import { type JSX } from 'preact'
import { ChannelModule } from '../components/ChannelModule/index.js'
import { ClipperModule } from '../components/ClipperModule/index.js'
import { CompressorModule } from '../components/CompressorModule/index.js'
import { DelayModule } from '../components/DelayModule/index.js'
import { EnvelopeModule } from '../components/EnvelopeModule/index.js'
import { KeyboardModule } from '../components/KeyboardModule/index.js'
import { LfoModule } from '../components/LfoModule/index.js'
import { LimiterModule } from '../components/LimiterModule/index.js'
import { MasterModule } from '../components/MasterModule/index.js'
import { MathModule } from '../components/MathModule/index.js'
import { MergerModule } from '../components/MergerModule/index.js'
import { NoiseModule } from '../components/NoiseModule/index.js'
import { PolyEnvelopeModule } from '../components/PolyEnvelopeModule/index.js'
import { PolyVcaModule } from '../components/PolyVcaModule/index.js'
import { PolyVcfModule } from '../components/PolyVcfModule/index.js'
import { PolyVcoModule } from '../components/PolyVcoModule/index.js'
import { ReverbModule } from '../components/ReverbModule/index.js'
import { ScopeModule } from '../components/ScopeModule/index.js'
import { SplitterModule } from '../components/SplitterModule/index.js'
import { type ModuleFrameProps } from '../components/SynthModule/index.js'
import { VcaModule } from '../components/VcaModule/index.js'
import { VcfModule } from '../components/VcfModule/index.js'
import { VcoModule } from '../components/VcoModule/index.js'
import { type PlacedModule } from './board.js'

export type SoundSwitch = {
  isSoundOn: boolean
  onSoundSwitched: (isSoundOn: boolean) => void
}

/** A kind and the component it is drawn as. The key carries the load generation, so a
 * patch landing remounts every module and each reads its settings as it mounts. The
 * master alone is handed the page's sound switch, which it shows in its header. */
export function renderModule (
  placedModule: PlacedModule,
  loadGeneration: number,
  frameProps: ModuleFrameProps,
  soundSwitch: SoundSwitch
): JSX.Element {
  const { kind } = placedModule
  const id = `${placedModule.id}-${loadGeneration}`
  if (kind === 'master') return <MasterModule key={id} {...frameProps} {...soundSwitch} />
  if (kind === 'keyboard') return <KeyboardModule key={id} {...frameProps} />
  if (kind === 'vco') return <VcoModule key={id} {...frameProps} />
  if (kind === 'poly-vco') return <PolyVcoModule key={id} {...frameProps} />
  if (kind === 'lfo') return <LfoModule key={id} {...frameProps} />
  if (kind === 'noise') return <NoiseModule key={id} {...frameProps} />
  if (kind === 'vcf') return <VcfModule key={id} {...frameProps} />
  if (kind === 'poly-vcf') return <PolyVcfModule key={id} {...frameProps} />
  if (kind === 'merger') return <MergerModule key={id} {...frameProps} />
  if (kind === 'splitter') return <SplitterModule key={id} {...frameProps} />
  if (kind === 'vca') return <VcaModule key={id} {...frameProps} />
  if (kind === 'poly-vca') return <PolyVcaModule key={id} {...frameProps} />
  if (kind === 'clipper') return <ClipperModule key={id} {...frameProps} />
  if (kind === 'envelope') return <EnvelopeModule key={id} {...frameProps} />
  if (kind === 'poly-envelope') return <PolyEnvelopeModule key={id} {...frameProps} />
  if (kind === 'delay') return <DelayModule key={id} {...frameProps} />
  if (kind === 'reverb') return <ReverbModule key={id} {...frameProps} />
  if (kind === 'compressor') return <CompressorModule key={id} {...frameProps} />
  if (kind === 'limiter') return <LimiterModule key={id} {...frameProps} />
  if (kind === 'math') return <MathModule key={id} {...frameProps} />
  if (kind === 'scope') return <ScopeModule key={id} {...frameProps} />
  return <ChannelModule key={id} {...frameProps} />
}
