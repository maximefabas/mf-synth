import { PORT_JACK_SIZE } from '../components/SynthModule/index.js'

/** **A marker cannot inherit the stroke of the line it caps**, so one is declared per
 * colour on the board and the line points at the one matching its own. The names are
 * CSS's own and so are already safe in an id. */
export function cableArrowheadId (color: string): string {
  return `cable-arrowhead-${color}`
}

/** A cable stops at the rim of the jack it reaches rather than at its centre, so the
 * arrowhead points at the hole instead of sitting inside it. Half a jack's width. */
export const CABLE_END_INSET = PORT_JACK_SIZE / 2

export function pulledBackTowards (
  from: { x: number, y: number },
  to: { x: number, y: number },
  inset: number
): { x: number, y: number } {
  const deltaX = to.x - from.x
  const deltaY = to.y - from.y
  const length = Math.hypot(deltaX, deltaY)
  if (length <= inset) return to
  const ratio = (length - inset) / length
  return { x: from.x + (deltaX * ratio), y: from.y + (deltaY * ratio) }
}
