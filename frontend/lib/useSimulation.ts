"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"

// ── Types ─────────────────────────────────────────────────────────────────────

export type SimStatus = "idle" | "running" | "finished"
export type Priority = "ALTA" | "MEDIA" | "BAJA"
export type DeadlockState = "none" | "detected" | "resolved"

export interface SimConfig {
  num_mesas: number
  num_clientes: number
  num_cocineros: number
  num_meseros: number
  escenario: number
}

export interface Stats {
  atendidos: number
  rechazados: number
  completados: number
  t_espera_prom: number
}

export interface Mesa {
  ocupada: boolean
  cliente_id?: number
  plato?: string
  prioridad?: Priority
  comiendo?: boolean
}

export interface WaitingClient {
  id: number
}

export interface OrderItem {
  cliente_id: number
  plato: string
  prioridad: Priority
}

export interface WorkerState {
  id: number
  estado: string
  plato?: string
  cliente_id?: number
  prioridad?: string
}

export interface ResourceStats {
  mesasOcupadas: number
  mesasTotal: number
  cocinosActivos: number
  meserosActivos: number
  pedidosEnCola: number
  clientesEsperando: number
  platosPreparados: number
  platosServidos: number
}

export interface LogEntry {
  id: number
  tipo: string
  msg: string
  ts: string
  pid?: number
  payload: Record<string, unknown>
}

export interface SimulationHook {
  status: SimStatus
  connected: boolean
  escenario: string
  escenarios: Record<string, string>
  config: SimConfig
  setConfig: (c: SimConfig) => void
  stats: Stats
  resourceStats: ResourceStats
  mesas: Mesa[]
  waitingClients: WaitingClient[]
  cola: OrderItem[]
  cocineros: Record<number, WorkerState>
  meseros: Record<number, WorkerState>
  logs: LogEntry[]
  lastEvent: LogEntry | null
  deadlockState: DeadlockState
  summary: (Stats & { escenario: string }) | null
  start: () => Promise<void>
  stop: () => Promise<void>
  reset: () => void
}

const BACKEND = "http://localhost:8081"
const WS_URL  = "ws://localhost:8081/ws"

const DEFAULT_CONFIG: SimConfig = {
  num_mesas: 5, num_clientes: 7, num_cocineros: 3, num_meseros: 2, escenario: 0,
}
const DEFAULT_STATS: Stats = { atendidos: 0, rechazados: 0, completados: 0, t_espera_prom: 0 }

function emptyMesas(n: number): Mesa[] {
  return Array.from({ length: n }, () => ({ ocupada: false }))
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useSimulation(): SimulationHook {
  const [status,        setStatus]        = useState<SimStatus>("idle")
  const [connected,     setConnected]     = useState(false)
  const [escenario,     setEscenario]     = useState("Normal")
  const [escenarios,    setEscenarios]    = useState<Record<string, string>>({})
  const [config,        setConfig]        = useState<SimConfig>(DEFAULT_CONFIG)
  const [stats,         setStats]         = useState<Stats>(DEFAULT_STATS)
  const [mesas,         setMesas]         = useState<Mesa[]>(emptyMesas(5))
  const [waitingClients,setWaitingClients]= useState<WaitingClient[]>([])
  const [cola,          setCola]          = useState<OrderItem[]>([])
  const [cocineros,     setCocineros]     = useState<Record<number, WorkerState>>({})
  const [meseros,       setMeseros]       = useState<Record<number, WorkerState>>({})
  const [logs,          setLogs]          = useState<LogEntry[]>([])
  const [lastEvent,     setLastEvent]     = useState<LogEntry | null>(null)
  const [deadlockState,  setDeadlockState]  = useState<DeadlockState>("none")
  const [summary,        setSummary]        = useState<(Stats & { escenario: string }) | null>(null)
  const [platosServidos, setPlatosServidos] = useState(0)

  // clientMesaMap tracks which visual slot each client occupies
  const clientMesaMapRef = useRef<Map<number, number>>(new Map())
  const logCounterRef    = useRef(0)

  const resourceStats = useMemo<ResourceStats>(() => ({
    mesasOcupadas:    mesas.filter(m => m.ocupada).length,
    mesasTotal:       mesas.length,
    cocinosActivos:   Object.values(cocineros).filter(c => c.estado === "cocinando").length,
    meserosActivos:   Object.values(meseros).filter(m => m.estado === "entregando").length,
    pedidosEnCola:    cola.length,
    clientesEsperando:waitingClients.length,
    platosPreparados: stats.completados,
    platosServidos,
  }), [mesas, cocineros, meseros, cola, waitingClients, stats.completados, platosServidos])

  // Resize mesa array when the user changes num_mesas in config (only when idle)
  useEffect(() => {
    if (status === "idle") {
      setMesas(emptyMesas(config.num_mesas))
      clientMesaMapRef.current.clear()
    }
  }, [config.num_mesas, status])

  // ── Event processor ──────────────────────────────────────────────────────────
  const handleEvent = useCallback((raw: Record<string, unknown>) => {
    const tipo    = raw.tipo as string
    const payload = (raw.payload ?? {}) as Record<string, unknown>
    const ts      = (raw.ts as string) ?? ""
    const pid     = raw.pid as number | undefined

    // Build log entry for every non-stat event
    const msg = (payload.msg as string) ?? ""
    if (tipo !== "stats_update" && tipo !== "stat") {
      logCounterRef.current += 1
      const entry: LogEntry = { id: logCounterRef.current, tipo, msg, ts, pid, payload }
      setLogs(prev => [...prev.slice(-199), entry])
      setLastEvent(entry)
    }

    switch (tipo) {
      // ── init: state snapshot on WebSocket connect/reconnect ─────────────────
      case "init":
        setStatus(payload.status as SimStatus)
        setEscenario(payload.escenario as string)
        setEscenarios(payload.escenarios as Record<string, string>)
        if (payload.stats) setStats(payload.stats as Stats)
        break

      // ── client lifecycle ─────────────────────────────────────────────────────
      case "cliente": {
        const estado = payload.estado as string
        const cid    = payload.cliente_id as number
        if (estado === "llegando") {
          setWaitingClients(prev => [...prev, { id: cid }])
        } else if (estado === "sentado") {
          setWaitingClients(prev => prev.filter(c => c.id !== cid))
          setMesas(prev => {
            const idx = prev.findIndex(m => !m.ocupada)
            if (idx === -1) return prev
            clientMesaMapRef.current.set(cid, idx)
            const next = [...prev]
            next[idx] = {
              ocupada: true, cliente_id: cid,
              plato: payload.plato as string,
              prioridad: payload.prioridad as Priority,
            }
            return next
          })
        } else if (estado === "comiendo") {
          setMesas(prev => {
            const idx = clientMesaMapRef.current.get(cid)
            if (idx === undefined) return prev
            const next = [...prev]
            next[idx] = { ...next[idx], comiendo: true }
            return next
          })
        } else if (estado === "fue") {
          setMesas(prev => {
            const idx = clientMesaMapRef.current.get(cid)
            if (idx === undefined) return prev
            clientMesaMapRef.current.delete(cid)
            const next = [...prev]
            next[idx] = { ocupada: false }
            return next
          })
        }
        break
      }

      // ── error events — handle client rejections that need mesa cleanup ───────
      case "error": {
        const cid   = payload.cliente_id as number | undefined
        const razon = payload.razon as string
        if (cid !== undefined) {
          if (razon === "sin_mesa") {
            // Never got a table — just remove from waiting queue
            setWaitingClients(prev => prev.filter(c => c.id !== cid))
          } else if (razon === "cola_llena" || razon === "timeout_plato") {
            // Was seated but got rejected later — free their mesa slot
            setMesas(prev => {
              const idx = clientMesaMapRef.current.get(cid)
              if (idx === undefined) return prev
              clientMesaMapRef.current.delete(cid)
              const next = [...prev]
              next[idx] = { ocupada: false }
              return next
            })
          }
        }
        break
      }

      // ── semaphore events — drive the order queue ─────────────────────────────
      case "sem": {
        const accion  = payload.accion as string
        const recurso = payload.recurso as string
        if (accion === "PUT" && recurso === "cola_pedidos") {
          const item: OrderItem = {
            cliente_id: payload.cliente_id as number,
            plato:      payload.plato      as string,
            prioridad:  (payload.prioridad ?? "MEDIA") as Priority,
          }
          setCola(prev => [...prev, item])
        } else if (accion === "GET" && recurso === "cola_pedidos") {
          const cid = payload.cliente_id as number
          setCola(prev => {
            const idx = prev.findIndex(o => o.cliente_id === cid)
            return idx !== -1 ? [...prev.slice(0, idx), ...prev.slice(idx + 1)] : prev
          })
        }
        break
      }

      // ── cook state ───────────────────────────────────────────────────────────
      case "cocinero": {
        const cid = payload.cocinero_id as number
        setCocineros(prev => ({
          ...prev,
          [cid]: {
            id: cid,
            estado:     payload.estado     as string,
            plato:      payload.plato      as string | undefined,
            cliente_id: payload.cliente_id as number | undefined,
            prioridad:  payload.prioridad  as string | undefined,
          },
        }))
        break
      }

      // ── waiter state ─────────────────────────────────────────────────────────
      case "mesero": {
        const mid = payload.mesero_id as number
        setMeseros(prev => ({
          ...prev,
          [mid]: {
            id: mid,
            estado:     payload.estado     as string,
            plato:      payload.plato      as string | undefined,
            cliente_id: payload.cliente_id as number | undefined,
          },
        }))
        if (payload.estado === "entregado") setPlatosServidos(n => n + 1)
        break
      }

      // ── live stats ───────────────────────────────────────────────────────────
      case "stats_update":
        setStats(payload as unknown as Stats)
        break

      // ── deadlock state machine ───────────────────────────────────────────────
      case "deadlock": {
        const estado = payload.estado as string
        if (estado === "detected") setDeadlockState("detected")
        else if (estado === "resolved") setDeadlockState("resolved")
        break
      }

      // ── simulation finished ──────────────────────────────────────────────────
      case "summary":
        setSummary(payload as unknown as Stats & { escenario: string })
        setStatus("finished")
        break

      // ── system events carry PIDs ─────────────────────────────────────────────
      case "system":
        if ((payload.status as string) !== undefined) {
          setStatus(payload.status as SimStatus)
        }
        break
    }
  }, [])

  // ── WebSocket connection (auto-reconnect) ─────────────────────────────────
  useEffect(() => {
    let ws: WebSocket | null = null
    let timer: ReturnType<typeof setTimeout>
    let dead = false

    const connect = () => {
      if (dead) return
      ws = new WebSocket(WS_URL)
      ws.onopen  = () => setConnected(true)
      ws.onclose = () => {
        setConnected(false)
        if (!dead) timer = setTimeout(connect, 2000)
      }
      ws.onerror = () => ws?.close()
      ws.onmessage = (e) => {
        try { handleEvent(JSON.parse(e.data as string)) } catch { /* ignore */ }
      }
    }

    connect()
    return () => {
      dead = true
      clearTimeout(timer)
      ws?.close()
    }
  }, [handleEvent])

  // ── Actions ──────────────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    // Reset visual state first
    setMesas(emptyMesas(config.num_mesas))
    setWaitingClients([])
    setCola([])
    setCocineros({})
    setMeseros({})
    setLogs([])
    setDeadlockState("none")
    setSummary(null)
    setStats(DEFAULT_STATS)
    setPlatosServidos(0)
    clientMesaMapRef.current.clear()
    logCounterRef.current = 0

    const escName = escenarios[String(config.escenario)] ?? "Normal"
    setEscenario(escName)
    setStatus("running")

    await fetch(`${BACKEND}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    }).catch(() => { /* backend offline */ })
  }, [config, escenarios])

  const stop = useCallback(async () => {
    await fetch(`${BACKEND}/stop`, { method: "POST" }).catch(() => {})
    setStatus("idle")
  }, [])

  const reset = useCallback(() => {
    fetch(`${BACKEND}/reset`, { method: "POST" }).catch(() => {})
    setStatus("idle")
    setSummary(null)
    setLogs([])
    setWaitingClients([])
    setCola([])
    setCocineros({})
    setMeseros({})
    setDeadlockState("none")
    setStats(DEFAULT_STATS)
    setPlatosServidos(0)
    setMesas(emptyMesas(config.num_mesas))
    clientMesaMapRef.current.clear()
    logCounterRef.current = 0
  }, [config.num_mesas])

  return {
    status, connected, escenario, escenarios, config, setConfig,
    stats, resourceStats, mesas, waitingClients, cola, cocineros, meseros,
    logs, lastEvent, deadlockState, summary, start, stop, reset,
  }
}
