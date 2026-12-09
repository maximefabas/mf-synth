/** **Every cable on the board gets its own colour, drawn at random**, because with two
 * substances left — a voltage and a note stream — a colour per kind said almost nothing,
 * while a colour per cable says the one thing a patch of thirty wires needs said: which
 * end of this is which.
 *
 * The names are CSS's own, and they are split in two by **CIE lightness, at L\* 50** —
 * the perceptual midpoint, which is where a colour stops reading as dark and starts
 * reading as light. Nothing straddles the line: the lightest of the dark bank is 48.3
 * and the darkest of the light bank is 50.6.
 *
 * **The split is there for a dark mode that does not exist yet.** A cable has to read
 * against the board it is drawn on, so a light board draws from the dark bank and a dark
 * board from the light one — and when that day comes, `BOARD_GROUND` below is the whole
 * of the change.
 *
 * Three names are deliberately absent. `black` and `white` are the page's own ink and
 * ground, so a cable wearing either would be indistinguishable from a module's border or
 * from nothing at all. And of the two pairs CSS spells twice, `cyan` and `magenta` are
 * dropped in favour of `aqua` and `fuchsia`, there being one colour behind each pair. */

/** Ordered by lightness, darkest first, so the bank's own shape is legible and the pivot
 * sits at the end of the list rather than somewhere in the middle of it. */
export const DARK_NAMED_COLORS: string[] = [
  'navy', 'darkblue', 'midnightblue', 'indigo', 'mediumblue', 'maroon', 'darkred', 'purple',
  'darkslateblue', 'darkslategray', 'blue', 'darkmagenta', 'rebeccapurple', 'darkgreen',
  'saddlebrown', 'brown', 'firebrick', 'darkviolet', 'blueviolet', 'darkolivegreen',
  'darkorchid', 'sienna', 'dimgray', 'mediumvioletred', 'slateblue', 'green', 'crimson',
  'royalblue', 'teal'
]

export const LIGHT_NAMED_COLORS: string[] = [
  'forestgreen', 'seagreen', 'olive', 'mediumslateblue', 'darkcyan', 'steelblue', 'slategray',
  'red', 'indianred', 'gray', 'mediumorchid', 'olivedrab', 'mediumpurple', 'lightslategray',
  'deeppink', 'chocolate', 'orangered', 'darkgoldenrod', 'dodgerblue', 'fuchsia',
  'palevioletred', 'cadetblue', 'peru', 'cornflowerblue', 'tomato', 'orchid', 'rosybrown',
  'mediumseagreen', 'hotpink', 'lightseagreen', 'lightcoral', 'salmon', 'coral', 'darkgray',
  'darkorange', 'violet', 'darksalmon', 'goldenrod', 'darkseagreen', 'deepskyblue', 'limegreen',
  'plum', 'darkkhaki', 'sandybrown', 'lightsalmon', 'orange', 'tan', 'darkturquoise',
  'mediumaquamarine', 'yellowgreen', 'mediumturquoise', 'burlywood', 'silver', 'lightsteelblue',
  'skyblue', 'lightskyblue', 'thistle', 'lightpink', 'turquoise', 'pink', 'lightblue',
  'lightgray', 'powderblue', 'lightgreen', 'gold', 'mediumspringgreen', 'lime', 'gainsboro',
  'springgreen', 'lawngreen', 'peachpuff', 'wheat', 'chartreuse', 'paleturquoise',
  'navajowhite', 'khaki', 'palegreen', 'aqua', 'palegoldenrod', 'moccasin', 'lavender',
  'greenyellow', 'bisque', 'aquamarine', 'mistyrose', 'antiquewhite', 'blanchedalmond',
  'papayawhip', 'linen', 'beige', 'lavenderblush', 'whitesmoke', 'oldlace', 'seashell',
  'yellow', 'aliceblue', 'lightgoldenrodyellow', 'cornsilk', 'lemonchiffon', 'ghostwhite',
  'lightcyan', 'floralwhite', 'honeydew', 'snow', 'azure', 'mintcream', 'lightyellow', 'ivory'
]

/** What the board is drawn on. The one line a dark mode changes. */
const BOARD_GROUND: 'light' | 'dark' = 'light'

const CABLE_COLOR_BANK = BOARD_GROUND === 'light' ? DARK_NAMED_COLORS : LIGHT_NAMED_COLORS

const FALLBACK_CABLE_COLOR = 'navy'

/** Drawn without looking at what is already on the board: two cables of one colour are
 * a coincidence a patch can live with, where keeping a tally of what is taken would run
 * out at thirty cables and have to start repeating anyway. */
export function randomCableColor (): string {
  const index = Math.floor(Math.random() * CABLE_COLOR_BANK.length)
  return CABLE_COLOR_BANK[index] ?? FALLBACK_CABLE_COLOR
}

/** A patch written before cables carried a colour names none, and so does one whose
 * colour is not a name this bank holds. Either way it gets one drawn now rather than
 * being refused: a colour is not what makes a patch valid. */
export function cableColorOrRandom (value: unknown): string {
  if (typeof value !== 'string') return randomCableColor()
  if (!CABLE_COLOR_BANK.includes(value)) return randomCableColor()
  return value
}
