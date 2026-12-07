export const MODIFIER_KEYS = ['shift', 'opt', 'cmd', 'ctrl'] as const

export type ModifierKey = (typeof MODIFIER_KEYS)[number]

export const SHORTCUT_ACTIONS = [
  'velocity-75',
  'velocity-50',
  'velocity-25',
  'octave-up',
  'octave-down'
] as const

export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number]

export const SHORTCUT_ACTION_LABELS: Record<ShortcutAction, string> = {
  'velocity-75': 'velocity 75%',
  'velocity-50': 'velocity 50%',
  'velocity-25': 'velocity 25%',
  'octave-up': 'octave +',
  'octave-down': 'octave -'
}

export type KeyboardShortcut = {
  modifiers: ModifierKey[]
  action: ShortcutAction | null
}

/** What a shortcut does to the note being pressed. Nothing matching leaves both alone,
 * which is why the identity is a value rather than a special case. */
export type NoteAlteration = {
  velocityFactor: number
  octaveOffset: number
}

export const UNALTERED_NOTE: NoteAlteration = { velocityFactor: 1, octaveOffset: 0 }

const SHORTCUT_ALTERATIONS: Record<ShortcutAction, NoteAlteration> = {
  'velocity-75': { velocityFactor: 0.75, octaveOffset: 0 },
  'velocity-50': { velocityFactor: 0.5, octaveOffset: 0 },
  'velocity-25': { velocityFactor: 0.25, octaveOffset: 0 },
  'octave-up': { velocityFactor: 1, octaveOffset: 1 },
  'octave-down': { velocityFactor: 1, octaveOffset: -1 }
}

export function isShortcutAction (value: string): value is ShortcutAction {
  return (SHORTCUT_ACTIONS as readonly string[]).includes(value)
}

export function blankShortcut (): KeyboardShortcut {
  return { modifiers: [], action: null }
}

export function isBlankShortcut (shortcut: KeyboardShortcut): boolean {
  return shortcut.modifiers.length === 0 && shortcut.action === null
}

function isFilledShortcut (shortcut: KeyboardShortcut): boolean {
  return shortcut.modifiers.length > 0 && shortcut.action !== null
}

/** Read off the event rather than tracked, so what a note is altered by is what was
 * held at the instant it was pressed — and a key already down keeps the alteration it
 * was pressed with, since nothing revisits it. `MODIFIER_KEYS`' own order is what makes
 * two combinations comparable. */
export function modifiersOfEvent (event: {
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  ctrlKey: boolean
}): ModifierKey[] {
  const held: ModifierKey[] = []
  if (event.shiftKey) held.push('shift')
  if (event.altKey) held.push('opt')
  if (event.metaKey) held.push('cmd')
  if (event.ctrlKey) held.push('ctrl')
  return held
}

export function formatModifiers (modifiers: ModifierKey[]): string {
  return modifiers.join('+')
}

function haveSameModifiers (firstShortcut: ModifierKey[], secondShortcut: ModifierKey[]): boolean {
  return formatModifiers(firstShortcut) === formatModifiers(secondShortcut)
}

export function isModifierCombinationTaken (
  shortcuts: KeyboardShortcut[],
  modifiers: ModifierKey[],
  exceptIndex: number
): boolean {
  return shortcuts.some((shortcut, shortcutIndex) => shortcutIndex !== exceptIndex
    && haveSameModifiers(shortcut.modifiers, modifiers))
}

/** Matching is exact: a combination fires the row that spells it and no other, so
 * holding shift and opt together never runs the shift row and the opt row both. What
 * composes is written as its own row. */
export function alterationFor (
  shortcuts: KeyboardShortcut[],
  modifiers: ModifierKey[]
): NoteAlteration {
  if (modifiers.length === 0) return UNALTERED_NOTE
  const matched = shortcuts.find(shortcut => isFilledShortcut(shortcut)
    && haveSameModifiers(shortcut.modifiers, modifiers))
  if (matched?.action === undefined || matched.action === null) return UNALTERED_NOTE
  return SHORTCUT_ALTERATIONS[matched.action]
}

/** One blank row past the last one in use, as a merger's inputs do. */
export function withTrailingBlankShortcut (shortcuts: KeyboardShortcut[]): KeyboardShortcut[] {
  const kept = [...shortcuts]
  while (kept.length > 0 && isBlankShortcut(kept[kept.length - 1] ?? blankShortcut())) kept.pop()
  return [...kept, blankShortcut()]
}
