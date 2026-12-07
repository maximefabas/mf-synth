import { type JSX } from 'preact'
import { clss } from '@design-edito/tools/agnostic/css/clss/index.js'
import './styles.css'

const c = clss('app')

export function App (): JSX.Element {
  return <div className={c()}>
    <h1 className={c('title')}>test-synth</h1>
  </div>
}
