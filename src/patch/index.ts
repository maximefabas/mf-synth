import { useEffect, useRef } from 'preact/hooks'
import { isSynthModuleKind, type SynthModuleKind } from '../synth/index.js'

export type PatchModule = {
  id: string
  kind: SynthModuleKind
  x: number
  y: number
}

export type PatchConnection = {
  id: string
  source: { moduleId: string, portId: string }
  destination: { moduleId: string, portId: string }
  /** The colour it was drawn in, so a board looks the same the next time it is opened.
   * Unchecked here on purpose — `cable-color/` answers for it, and a colour it does not
   * recognise gets a new one rather than refusing the whole file. */
  color?: unknown
}

export type Patch = {
  modules: PatchModule[]
  connections: PatchConnection[]
  /** One entry per module, shaped by the module itself. The patch carries it without
   * ever reading it: what a block holds is the block's own business. */
  settings: Record<string, unknown>
}

export const PATCH_FILE_NAME = 'patch.json'

type SettingsReader = {
  /** The module instance that registered it, so that the one being replaced under the
   * same id on a load cannot delete what its successor has just put there. */
  owner: object
  read: () => unknown
}

const settingsReaders = new Map<string, SettingsReader>()
let loadedSettings: Record<string, unknown> = {}

/** What a load handed this module, read once: a block is given its settings at birth
 * and owns them from then on, which is why the artboard remounts every module rather
 * than pushing new values into live ones. Called before the state it feeds. */
export function useLoadedModuleSettings<Settings> (moduleId: string): Settings | undefined {
  const loadedRef = useRef<Settings | undefined>(loadedSettings[moduleId] as Settings | undefined)
  return loadedRef.current
}

/** A module's own state, kept where the module keeps it and read only when a patch is
 * written. The reader is replaced on every render so what it closes over is current,
 * which costs a map write and saves lifting every control into the artboard. Called
 * after the state it reads. */
export function useModuleSettingsReader<Settings> (moduleId: string, settings: Settings): void {
  const ownerRef = useRef({})
  settingsReaders.set(moduleId, { owner: ownerRef.current, read: () => settings })
  useEffect(() => () => {
    if (settingsReaders.get(moduleId)?.owner === ownerRef.current) settingsReaders.delete(moduleId)
  }, [moduleId])
}

export function readPatch (modules: PatchModule[], connections: PatchConnection[]): Patch {
  const settings: Record<string, unknown> = {}
  modules.forEach(patchModule => {
    const reader = settingsReaders.get(patchModule.id)
    if (reader !== undefined) settings[patchModule.id] = reader.read()
  })
  return { modules, connections, settings }
}

/** Held for the modules about to mount, which read it as they go: a block is handed its
 * settings once, at birth, and owns them from then on. */
export function holdLoadedSettings (settings: Record<string, unknown>): void {
  loadedSettings = settings
}

function isPatchPort (value: unknown): value is { moduleId: string, portId: string } {
  if (typeof value !== 'object' || value === null) return false
  const port = value as Record<string, unknown>
  return typeof port.moduleId === 'string' && typeof port.portId === 'string'
}

/** A file off a disk is not to be trusted, so every field is checked before it reaches
 * the artboard's state — a malformed patch is refused whole rather than half-applied. */
export function parsePatch (text: string): Patch | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const candidate = parsed as Record<string, unknown>
  if (!Array.isArray(candidate.modules) || !Array.isArray(candidate.connections)) return null
  const modules: PatchModule[] = []
  for (const value of candidate.modules) {
    if (typeof value !== 'object' || value === null) return null
    const patchModule = value as Record<string, unknown>
    if (typeof patchModule.id !== 'string'
      || typeof patchModule.kind !== 'string'
      || !isSynthModuleKind(patchModule.kind)
      || typeof patchModule.x !== 'number'
      || typeof patchModule.y !== 'number') return null
    modules.push({ id: patchModule.id, kind: patchModule.kind, x: patchModule.x, y: patchModule.y })
  }
  const connections: PatchConnection[] = []
  for (const value of candidate.connections) {
    if (typeof value !== 'object' || value === null) return null
    const connection = value as Record<string, unknown>
    if (typeof connection.id !== 'string'
      || !isPatchPort(connection.source)
      || !isPatchPort(connection.destination)) return null
    connections.push({
      id: connection.id,
      source: connection.source,
      destination: connection.destination,
      color: connection.color
    })
  }
  const settings = typeof candidate.settings === 'object' && candidate.settings !== null
    ? candidate.settings as Record<string, unknown>
    : {}
  return { modules, connections, settings }
}
