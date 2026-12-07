import { useEffect, useRef, useState } from 'preact/hooks'

/** The third thing a cable can carry, and the only one that is neither a Web Audio
 * stream nor an edge: a plain number, held rather than sampled, read whenever anyone
 * asks. `audio/` and `events/` are its siblings and all three are the same shape.
 *
 * **It is a control rate and nothing more.** A numeric value moves when something sets
 * it, which in practice is once a frame, so it drives what is not continuous anyway — a
 * voice count, an octave, a partial count — and never an audio-rate modulation. That
 * limitation is the reason it exists: those parameters are plain JS values with no
 * `Param` for a cable to reach, and a number written through the setter is **unit
 * correct** where a `connect()` into a decibel parameter is not. */
export type NumericPortAddress = {
  moduleId: string
  portId: string
}

export type NumericConnection = {
  source: NumericPortAddress
  destination: NumericPortAddress
}

export type NumericEmitter = {
  read: () => number
  subscribe: (listener: () => void) => void
  unsubscribe: (listener: () => void) => void
  write: (value: number) => void
}

export function createNumericEmitter (initialValue: number): NumericEmitter {
  let held = initialValue
  const listeners = new Set<() => void>()
  return {
    read: () => held,
    subscribe: listener => { listeners.add(listener) },
    unsubscribe: listener => { listeners.delete(listener) },
    write: value => {
      if (value === held) return
      held = value
      listeners.forEach(listener => listener())
    }
  }
}

export type ModuleNumericPorts = {
  emitters: Record<string, NumericEmitter>
  listeners: Record<string, (value: number) => void>
}

const modulePorts = new Map<string, ModuleNumericPorts>()

type AppliedConnection = {
  connection: NumericConnection
  notify: () => void
}

const appliedConnections = new Map<string, AppliedConnection>()

/** Built once per port and kept, for the same reason the event transport keeps its own:
 * a subscription points at the object it was made on, not at whatever the record holds
 * after the module's port list has moved. */
export function registerModuleNumeric (moduleId: string, ports: ModuleNumericPorts): void {
  modulePorts.set(moduleId, ports)
}

export function unregisterModuleNumeric (moduleId: string): void {
  modulePorts.delete(moduleId)
}

function emitterOf (address: NumericPortAddress): NumericEmitter | undefined {
  return modulePorts.get(address.moduleId)?.emitters[address.portId]
}

function listenerOf (address: NumericPortAddress): ((value: number) => void) | undefined {
  return modulePorts.get(address.moduleId)?.listeners[address.portId]
}

export function applyNumericConnections (connections: Record<string, NumericConnection>): void {
  appliedConnections.forEach((applied, connectionId) => {
    if (connections[connectionId] !== undefined) return
    emitterOf(applied.connection.source)?.unsubscribe(applied.notify)
    appliedConnections.delete(connectionId)
  })
  Object.entries(connections).forEach(([connectionId, connection]) => {
    if (appliedConnections.has(connectionId)) return
    const emitter = emitterOf(connection.source)
    const listener = listenerOf(connection.destination)
    if (emitter === undefined || listener === undefined) return
    const notify = (): void => { listener(emitter.read()) }
    emitter.subscribe(notify)
    notify()
    appliedConnections.set(connectionId, { connection, notify })
  })
}

/** A module's own numeric out, written whenever it has something new to say. */
export function useNumericEmitter (initialValue: number): NumericEmitter {
  const emitterRef = useRef<NumericEmitter | null>(null)
  if (emitterRef.current === null) emitterRef.current = createNumericEmitter(initialValue)
  return emitterRef.current
}

/** What a numeric in port is being told, as state the module can render and act on. */
export function useNumericInput (isDriven: boolean): {
  value: number | null
  listener: (value: number) => void
} {
  const [value, setValue] = useState<number | null>(null)
  const listenerRef = useRef((incoming: number) => { setValue(incoming) })
  useEffect(() => {
    if (!isDriven) setValue(null)
  }, [isDriven])
  return { value: isDriven ? value : null, listener: listenerRef.current }
}
