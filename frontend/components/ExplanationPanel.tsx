"use client"

import { LogEntry, SimStatus, DeadlockState, Stats } from "@/lib/useSimulation"

interface ExplanationPanelProps {
  lastEvent: LogEntry | null
  status: SimStatus
  deadlockState: DeadlockState
  stats: Stats
}

type Tone = "neutral" | "info" | "warning" | "error" | "success"

function buildExplanation(
  lastEvent: LogEntry | null,
  status: SimStatus,
  deadlockState: DeadlockState,
  stats: Stats,
): { text: string; tone: Tone } {
  if (status === "idle") {
    return { text: "Configura los parámetros en el panel derecho y presiona ▶ Iniciar. Los tres procesos del restaurante se forcarán (fork) y los semáforos comenzarán a operar.", tone: "neutral" }
  }
  if (status === "finished") {
    return { text: `Simulación finalizada. ${stats.atendidos} clientes atendidos, ${stats.rechazados} rechazados, ${stats.completados} pedidos completados. Promedio de espera por mesa: ${stats.t_espera_prom}s.`, tone: "success" }
  }
  if (deadlockState === "detected") {
    return { text: "🔴 DEADLOCK ACTIVO — Dos cocineros están en espera circular: Cocinero 1 tiene recurso_A y espera recurso_B; Cocinero 2 tiene recurso_B y espera recurso_A. El sistema aplicará preemption para resolver.", tone: "error" }
  }
  if (!lastEvent) {
    return { text: "Iniciando simulación… Los procesos se están forkeando. Cada uno tendrá su propio PID.", tone: "info" }
  }

  const { tipo, payload } = lastEvent
  const fmt = (n: number) => String(n).padStart(2, "0")

  switch (tipo) {
    case "system": {
      const pids = payload.pids as Record<string, number> | undefined
      if (pids) {
        return { text: `Tres procesos forkeados — PID Clientes: ${pids.clientes}, PID Cocina: ${pids.cocina}, PID Servicio: ${pids.servicio}. Cada proceso tiene su propio espacio de memoria y se comunica mediante colas multiprocessing.`, tone: "info" }
      }
      return { text: payload.msg as string, tone: "neutral" }
    }

    case "cliente": {
      const estado = payload.estado as string
      const cid    = payload.cliente_id as number
      const plato  = payload.plato as string
      const prio   = payload.prioridad as string
      if (estado === "llegando")  return { text: `Cliente ${fmt(cid)} llegó al restaurante. Intentará adquirir sem_mesas (ACQUIRE). Si el contador está en 0, el hilo quedará bloqueado hasta que se libere una mesa.`, tone: "neutral" }
      if (estado === "sentado")   return { text: `Cliente ${fmt(cid)} obtuvo mesa (sem_mesas decrementado). Ordenó "${plato}" — prioridad asignada: ${prio}. El pedido fue a la sub-cola ${prio} de ColaConPrioridad.`, tone: "info" }
      if (estado === "comiendo")  return { text: `Cliente ${fmt(cid)} recibió su "${plato}" y está comiendo. La mesa permanece bloqueada hasta que termine. El evento_listo fue activado por el mesero.`, tone: "neutral" }
      if (estado === "fue")       return { text: `Cliente ${fmt(cid)} terminó y liberó la mesa (sem_mesas RELEASE, contador incrementado). Clientes atendidos hasta ahora: ${stats.atendidos}.`, tone: "success" }
      break
    }

    case "cocinero": {
      const estado  = payload.estado as string
      const cid     = payload.cocinero_id as number
      const plato   = payload.plato as string
      const prio    = payload.prioridad as string
      const cid_cli = payload.cliente_id as number
      const t       = payload.t_cocina as number
      if (estado === "cocinando") return { text: `Cocinero ${cid} tomó el pedido de mayor prioridad disponible [${prio}]: "${plato}" para Cliente ${fmt(cid_cli)}. Adquirió un slot de sem_espacio_cocina (ACQUIRE, capacidad 5).`, tone: "neutral" }
      if (estado === "listo")     return { text: `Cocinero ${cid} terminó "${plato}" en ${t}s. Liberó el slot de sem_espacio_cocina (RELEASE). El plato pasó a cola_comida para que un mesero lo entregue.`, tone: "info" }
      if (estado === "cerrado")   return { text: `Cocinero ${cid} cerró su turno — todos los clientes han sido procesados.`, tone: "neutral" }
      break
    }

    case "mesero": {
      const estado = payload.estado as string
      const mid    = payload.mesero_id as number
      const plato  = payload.plato as string
      const cid    = payload.cliente_id as number
      const t      = payload.t_entrega as number
      if (estado === "entregando") return { text: `Mesero ${mid} tomó "${plato}" de cola_comida y está llevándolo al Cliente ${fmt(cid)}.`, tone: "neutral" }
      if (estado === "entregado")  return { text: `Mesero ${mid} entregó "${plato}" al Cliente ${fmt(cid)} en ${t}s. Activó evento_listo.set() para desbloquearlo.`, tone: "info" }
      break
    }

    case "sem": {
      const accion  = payload.accion as string
      const recurso = payload.recurso as string
      const desc: Record<string, string> = {
        sem_mesas:          "controla las mesas disponibles (capacidad configurable)",
        sem_espacio_cocina: "controla los slots de cocina (capacidad 5)",
        cola_pedidos:       "cola de pedidos ordenada por prioridad (ALTA→MEDIA→BAJA)",
        cola_comida:        "cola de platos listos para entregar",
        evento_listo:       "señal de notificación entre mesero y cliente",
      }
      return { text: `[SEM ${accion}] ${recurso} — ${desc[recurso] ?? recurso}. ${payload.msg}`, tone: "neutral" }
    }

    case "error": {
      const razon = payload.razon as string
      const razones: Record<string, string> = {
        sin_mesa:       "no había mesas disponibles (sem_mesas en 0)",
        cola_llena:     "la sub-cola de esa prioridad está llena",
        timeout_plato:  "el plato no llegó en el tiempo límite configurado",
      }
      return { text: `❌ Cliente rechazado — motivo: ${razones[razon] ?? razon}. El cliente liberó todos sus recursos para evitar un deadlock potencial.`, tone: "error" }
    }

    case "deadlock": {
      const estado  = payload.estado as string
      const cid     = payload.cocinero_id as number
      const recurso = payload.recurso as string
      if (estado === "intentando") return { text: `Cocinero ${cid} intenta adquirir ${recurso}…`, tone: "warning" }
      if (estado === "adquirido")  return { text: `Cocinero ${cid} adquirió ${recurso}. Ahora intentará el segundo recurso — si otro cocinero ya lo tiene, se producirá una espera circular.`, tone: "warning" }
      if (estado === "esperando")  return { text: `⚠️ Cocinero ${cid} está bloqueado esperando ${recurso}. Posible deadlock si hay espera circular. El timeout de ${4}s lo detectará.`, tone: "warning" }
      if (estado === "detected")   return { text: `🔴 DEADLOCK DETECTADO en Cocinero ${cid}: espera circular confirmada. Aplicando preemption (liberación forzada).`, tone: "error" }
      if (estado === "resolved")   return { text: `✅ Deadlock resuelto. Cocinero ${cid} liberó su recurso y reintentará con orden canónico A→B. Técnica: prevención por ordenamiento de recursos.`, tone: "success" }
      break
    }

    case "summary":
      return { text: "Simulación completada. Consulta el resumen final.", tone: "success" }
  }

  return { text: (payload.msg as string) || "Procesando…", tone: "neutral" }
}

const TONE_STYLES: Record<Tone, string> = {
  neutral: "border-gray-700 bg-gray-900 text-gray-300",
  info:    "border-blue-800/50 bg-blue-950/30 text-blue-200",
  warning: "border-yellow-700/50 bg-yellow-950/30 text-yellow-200",
  error:   "border-red-800/50 bg-red-950/30 text-red-200",
  success: "border-green-800/50 bg-green-950/30 text-green-200",
}

export function ExplanationPanel({ lastEvent, status, deadlockState, stats }: ExplanationPanelProps) {
  const { text, tone } = buildExplanation(lastEvent, status, deadlockState, stats)

  return (
    <div className={`shrink-0 border-t px-5 py-3 text-[12px] leading-relaxed transition-colors ${TONE_STYLES[tone]}`}>
      <span className="font-semibold text-gray-500 mr-2 text-[10px] uppercase tracking-widest">
        Estado actual
      </span>
      {text}
    </div>
  )
}
