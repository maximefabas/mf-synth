import type { MidiNoteEvent } from '../midi/index.js'

/** The half of a patch no `connect()` call can carry, **and a note stream is the whole of
 * it**: a gate used to travel here too, until it went back to being the voltage it is in
 * hardware. `audio/` holds the other half, and the two are deliberately the same shape —
 * a module registers what each of its ports is, the artboard subscribes by difference,
 * and nothing else knows either exists. */
export type PortEvent = { kind: 'note-stream', note: MidiNoteEvent }

export type PortEventListener = (portEvent: PortEvent) => void

export type PortEventEmitter = {
  subscribe: (listener: PortEventListener) => void
  unsubscribe: (listener: PortEventListener) => void
  emit: (portEvent: PortEvent) => void
}

export function createPortEventEmitter (): PortEventEmitter {
  const listeners = new Set<PortEventListener>()
  return {
    subscribe: listener => { listeners.add(listener) },
    unsubscribe: listener => { listeners.delete(listener) },
    emit: portEvent => { listeners.forEach(listener => listener(portEvent)) }
  }
}

export type ModuleEventPorts = {
  emitters: Record<string, PortEventEmitter>
  listeners: Record<string, PortEventListener>
}

export type EventPortAddress = {
  moduleId: string
  portId: string
}

export type EventConnection = {
  source: EventPortAddress
  destination: EventPortAddress
}

type AppliedConnection = {
  connection: EventConnection
  listener: PortEventListener
}

const modulePorts = new Map<string, ModuleEventPorts>()
const appliedConnections = new Map<string, AppliedConnection>()

/** **An emitter and a listener must outlive their registration.** A module re-registers
 * whenever its port list moves — a keyboard's voice count does it — and a subscription
 * already made points at the object it was made on, not at whatever the record holds
 * now. So a module builds these once, keyed by port, and hands the same ones back. */
export function registerModuleEvents (moduleId: string, ports: ModuleEventPorts): void {
  modulePorts.set(moduleId, ports)
}

export function unregisterModuleEvents (moduleId: string): void {
  modulePorts.delete(moduleId)
}

function emitterOf (address: EventPortAddress): PortEventEmitter | undefined {
  return modulePorts.get(address.moduleId)?.emitters[address.portId]
}

function listenerOf (address: EventPortAddress): PortEventListener | undefined {
  return modulePorts.get(address.moduleId)?.listeners[address.portId]
}

export function applyEventConnections (connections: Record<string, EventConnection>): void {
  appliedConnections.forEach((applied, connectionId) => {
    if (connections[connectionId] !== undefined) return
    emitterOf(applied.connection.source)?.unsubscribe(applied.listener)
    appliedConnections.delete(connectionId)
  })
  Object.entries(connections).forEach(([connectionId, connection]) => {
    if (appliedConnections.has(connectionId)) return
    const emitter = emitterOf(connection.source)
    const listener = listenerOf(connection.destination)
    if (emitter === undefined || listener === undefined) return
    emitter.subscribe(listener)
    appliedConnections.set(connectionId, { connection, listener })
  })
}
