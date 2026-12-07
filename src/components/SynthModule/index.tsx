import { type ComponentChildren, type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('synth-module')

type Props = {
  title: string
  columnSpan?: number
  children: ComponentChildren
}

export function SynthModule ({
  title,
  columnSpan = 1,
  children
}: Props): JSX.Element {
  return <div
    className={c()}
    style={{ '--PRV-column-span': columnSpan }}>
    <h2 className={c('title')}>{title}</h2>
    {children}
  </div>
}
