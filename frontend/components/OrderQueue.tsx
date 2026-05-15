"use client"

import { OrderItem, Priority } from "@/lib/useSimulation"

interface OrderQueueProps {
  cola: OrderItem[]
}

const PRIORITY_ORDER: Record<Priority, number> = { ALTA: 0, MEDIA: 1, BAJA: 2 }

const PRIORITY_STYLES: Record<Priority, string> = {
  ALTA:  "bg-red-500/20 text-red-400 border-red-500/30",
  MEDIA: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  BAJA:  "bg-green-500/20 text-green-400 border-green-500/30",
}

export function OrderQueue({ cola }: OrderQueueProps) {
  const sorted = [...cola].sort(
    (a, b) => PRIORITY_ORDER[a.prioridad] - PRIORITY_ORDER[b.prioridad]
  )

  return (
    <div>
      <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-2">
        Cola de pedidos ({cola.length})
      </h2>
      {sorted.length === 0 ? (
        <p className="text-[11px] text-gray-600 italic">Sin pedidos pendientes</p>
      ) : (
        <div className="space-y-1">
          {sorted.map((item, i) => (
            <div
              key={`${item.cliente_id}-${i}`}
              className="flex items-center gap-2 rounded px-2 py-1.5 bg-gray-800/60 border border-gray-700/50 text-[12px]"
            >
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${PRIORITY_STYLES[item.prioridad]}`}>
                {item.prioridad}
              </span>
              <span className="text-gray-200 flex-1 truncate">{item.plato}</span>
              <span className="text-gray-500 font-mono text-[10px]">
                C{String(item.cliente_id).padStart(2, "0")}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
