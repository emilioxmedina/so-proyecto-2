"use client"

import { Mesa, WorkerState, SimStatus, Priority } from "@/lib/useSimulation"

interface RestaurantMapProps {
  mesas: Mesa[]
  cocineros: Record<number, WorkerState>
  meseros: Record<number, WorkerState>
  status: SimStatus
}

const PRIORITY_DOT: Record<Priority, string> = {
  ALTA:  "bg-red-500",
  MEDIA: "bg-yellow-500",
  BAJA:  "bg-green-500",
}

export function RestaurantMap({ mesas, cocineros, meseros, status }: RestaurantMapProps) {
  const cociners = Object.values(cocineros)
  const waiters  = Object.values(meseros)

  return (
    <div className="space-y-4">
      {/* Tables grid */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">
          Mesas ({mesas.filter(m => m.ocupada).length}/{mesas.length} ocupadas)
        </h2>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(mesas.length, 5)}, minmax(0,1fr))` }}>
          {mesas.map((mesa, i) => (
            <MesaCell key={i} index={i + 1} mesa={mesa} />
          ))}
        </div>
      </div>

      {/* Workers */}
      {status !== "idle" && (
        <div className="grid grid-cols-2 gap-3">
          <WorkerColumn title="👨‍🍳 Cocina" workers={cociners} color="amber" />
          <WorkerColumn title="🛎️  Servicio" workers={waiters} color="green" />
        </div>
      )}
    </div>
  )
}

function MesaCell({ index, mesa }: { index: number; mesa: Mesa }) {
  const occupied = mesa.ocupada
  return (
    <div
      className={`rounded-lg border p-2 text-center transition-all ${
        occupied
          ? "bg-blue-900/50 border-blue-700 shadow-sm shadow-blue-900"
          : "bg-gray-800 border-gray-700"
      }`}
      style={{ minHeight: "4.5rem" }}
    >
      <div className={`text-[10px] font-mono mb-1 ${occupied ? "text-blue-300" : "text-gray-600"}`}>
        M{index}
      </div>
      {occupied ? (
        <>
          <div className="text-xs font-semibold text-white truncate">
            C{String(mesa.cliente_id).padStart(2, "0")}
          </div>
          <div className="text-[10px] text-blue-300 truncate leading-tight mt-0.5">
            {mesa.plato?.split(" ").slice(0, 2).join(" ")}
          </div>
          {mesa.prioridad && (
            <div className={`mx-auto mt-1 w-2 h-2 rounded-full ${PRIORITY_DOT[mesa.prioridad]}`} />
          )}
        </>
      ) : (
        <div className="text-[10px] text-gray-600 mt-2">libre</div>
      )}
    </div>
  )
}

const ESTADO_LABEL: Record<string, string> = {
  listo:      "en espera",
  cocinando:  "cocinando",
  entregando: "entregando",
  entregado:  "entregado",
  cerrado:    "cerrado",
}

function WorkerColumn({
  title, workers, color,
}: { title: string; workers: WorkerState[]; color: "amber" | "green" }) {
  const textColor = color === "amber" ? "text-amber-400" : "text-green-400"
  const bgActive  = color === "amber" ? "bg-amber-900/20 border-amber-800/40" : "bg-green-900/20 border-green-800/40"

  return (
    <div>
      <h3 className={`text-[11px] font-semibold uppercase tracking-widest mb-1 ${textColor}`}>
        {title}
      </h3>
      <div className="space-y-1">
        {workers.length === 0 && (
          <p className="text-[11px] text-gray-600 italic">sin actividad</p>
        )}
        {workers.map(w => {
          const isActive = w.estado === "cocinando" || w.estado === "entregando"
          return (
            <div
              key={w.id}
              className={`rounded px-2 py-1 border text-[11px] ${
                isActive ? bgActive : "bg-gray-800/50 border-gray-700/40"
              }`}
            >
              <span className={`font-mono font-semibold ${isActive ? textColor : "text-gray-500"}`}>
                #{w.id}
              </span>
              <span className="text-gray-400 mx-1">·</span>
              <span className={isActive ? "text-gray-200" : "text-gray-500"}>
                {ESTADO_LABEL[w.estado] ?? w.estado}
              </span>
              {w.plato && (
                <span className="text-gray-500 ml-1 truncate"> {w.plato.split(" ")[0]}</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
