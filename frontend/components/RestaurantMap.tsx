"use client"

import { Mesa, WorkerState, SimStatus, Priority, WaitingClient, OrderItem } from "@/lib/useSimulation"

// ── Color / emoji helpers ──────────────────────────────────────────────────────

const CLIENT_COLORS = [
  "#3b82f6", "#10b981", "#8b5cf6", "#f43f5e", "#f59e0b",
  "#06b6d4", "#ec4899", "#14b8a6", "#f97316", "#6366f1",
  "#84cc16", "#ef4444", "#0ea5e9", "#a855f7", "#22c55e",
]
function clientBg(cid: number) { return CLIENT_COLORS[(cid - 1) % CLIENT_COLORS.length] }

const DISH_EMOJI: Record<string, string> = {
  "Pasta Carbonara": "🍝", "Pollo a la Plancha": "🍗", "Sopa de Tomate": "🍅",
  "Filete de Res": "🥩", "Ensalada César": "🥗", "Pizza Margarita": "🍕",
  "Tacos de Carne": "🌮", "Salmón al Horno": "🐟", "Risotto": "🍚", "Hamburguesa": "🍔",
}
function dishEmoji(plato?: string): string {
  return (plato && DISH_EMOJI[plato]) ?? "🍽️"
}

const PRIORITY_COLOR: Record<Priority, string> = {
  ALTA:  "#ef4444",
  MEDIA: "#eab308",
  BAJA:  "#22c55e",
}

// ── Component ─────────────────────────────────────────────────────────────────

interface RestaurantMapProps {
  mesas: Mesa[]
  cocineros: Record<number, WorkerState>
  meseros: Record<number, WorkerState>
  status: SimStatus
  waitingClients: WaitingClient[]
  cola: OrderItem[]
}

export function RestaurantMap({
  mesas, cocineros, meseros, status, waitingClients, cola,
}: RestaurantMapProps) {
  const cociners  = Object.values(cocineros)
  const waiters   = Object.values(meseros)
  const tableCols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(mesas.length))))

  return (
    <div className="grid grid-cols-[180px_1fr_200px] gap-4 min-h-[300px]">

      {/* ── Left: Entrance + Waiters ─────────────────────────────────────────── */}
      <div className="space-y-3">
        <ZoneHeader icon="🚪" title="Entrada" />

        <div className="bg-gray-800/40 rounded-lg p-3 min-h-[90px]">
          <div className="text-xs text-gray-400 mb-2 font-medium">
            Fila de espera ({waitingClients.length})
          </div>
          {waitingClients.length === 0 ? (
            <p className="text-xs text-gray-400 italic text-center py-2">vacía</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {waitingClients.map(c => (
                <ClientAvatar key={c.id} cid={c.id} size="sm" />
              ))}
            </div>
          )}
        </div>

        {waiters.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-xs text-green-400 font-semibold uppercase tracking-widest">
              🛎️ Meseros
            </div>
            {waiters.map(w => (
              <WaiterCard key={w.id} waiter={w} />
            ))}
          </div>
        )}
      </div>

      {/* ── Center: Dining Room ──────────────────────────────────────────────── */}
      <div className="space-y-2">
        <ZoneHeader
          icon="🍽️"
          title={`Comedor (${mesas.filter(m => m.ocupada).length}/${mesas.length} mesas)`}
        />
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: `repeat(${tableCols}, minmax(0, 1fr))` }}
        >
          {mesas.map((mesa, i) => (
            <TableCell key={i} index={i + 1} mesa={mesa} />
          ))}
        </div>
      </div>

      {/* ── Right: Kitchen ───────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <ZoneHeader icon="👨‍🍳" title="Cocina" />

        {cociners.length === 0 ? (
          <p className="text-xs text-gray-400 italic">sin actividad</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {cociners.map(c => (
              <CookCard key={c.id} cook={c} />
            ))}
          </div>
        )}

        {cola.length > 0 && (
          <div className="space-y-1 mt-1">
            <div className="text-xs text-orange-400 font-semibold uppercase tracking-widest">
              📋 Pedidos ({cola.length})
            </div>
            <div className="space-y-1">
              {cola.map((order, i) => (
                <OrderBadge key={`${order.cliente_id}-${i}`} order={order} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function ZoneHeader({ icon, title }: { icon: string; title: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-gray-700 pb-2">
      <span className="text-lg leading-none">{icon}</span>
      <span className="text-sm font-semibold text-gray-300">{title}</span>
    </div>
  )
}

function ClientAvatar({ cid, size = "md" }: { cid: number; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "w-8 h-8 text-xs" : "w-10 h-10 text-sm"
  return (
    <div
      className={`${cls} rounded-full flex items-center justify-center font-bold text-white shrink-0`}
      style={{ backgroundColor: clientBg(cid) }}
      title={`Cliente ${cid}`}
    >
      {cid}
    </div>
  )
}

function TableCell({ index, mesa }: { index: number; mesa: Mesa }) {
  const { ocupada, cliente_id, plato, comiendo } = mesa
  return (
    <div
      className={`rounded-xl border p-2 text-center transition-all duration-300 ${
        !ocupada
          ? "bg-gray-800/50 border-gray-700/60"
          : comiendo
          ? "bg-emerald-900/30 border-emerald-700/60 shadow-sm shadow-emerald-900/40"
          : "bg-blue-900/30 border-blue-700/60 shadow-sm shadow-blue-900/40"
      }`}
      style={{ minHeight: "5.5rem" }}
    >
      <div className={`text-xs font-mono mb-1 ${ocupada ? "text-gray-300" : "text-gray-500"}`}>
        T{index}
      </div>
      {ocupada && cliente_id !== undefined ? (
        <div className="flex flex-col items-center gap-0.5">
          <ClientAvatar cid={cliente_id} size="sm" />
          <div className={`text-lg leading-none ${comiendo ? "animate-bounce" : ""}`}>
            {dishEmoji(plato)}
          </div>
        </div>
      ) : (
        <div className="text-xs text-gray-400 mt-2">libre</div>
      )}
    </div>
  )
}

function CookCard({ cook }: { cook: WorkerState }) {
  const cooking = cook.estado === "cocinando"
  return (
    <div
      className={`rounded-lg border p-2 text-center transition-all ${
        cooking
          ? "bg-amber-900/30 border-amber-600/50"
          : "bg-gray-800/40 border-gray-700/40"
      }`}
    >
      <div className={`text-2xl leading-none ${cooking ? "animate-pulse" : ""}`}>
        {cooking ? "🔥" : "👨‍🍳"}
      </div>
      <div className={`text-xs font-mono font-bold mt-1 ${cooking ? "text-amber-300" : "text-gray-400"}`}>
        C{cook.id}
      </div>
      {cooking && cook.plato && (
        <div className="text-base leading-none mt-0.5" title={cook.plato}>
          {dishEmoji(cook.plato)}
        </div>
      )}
    </div>
  )
}

function WaiterCard({ waiter }: { waiter: WorkerState }) {
  const delivering = waiter.estado === "entregando"
  return (
    <div
      className={`rounded border px-2 py-1.5 text-xs flex items-center gap-2 transition-all ${
        delivering
          ? "bg-green-900/30 border-green-700/50"
          : "bg-gray-800/40 border-gray-700/40"
      }`}
    >
      <span className="text-base leading-none">{delivering ? "🏃" : "🛎️"}</span>
      <span className={`font-mono font-bold ${delivering ? "text-green-300" : "text-gray-400"}`}>
        M{waiter.id}
      </span>
      {delivering && waiter.cliente_id !== undefined && (
        <>
          <span className="text-gray-400">→</span>
          <div
            className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
            style={{ backgroundColor: clientBg(waiter.cliente_id) }}
          >
            {waiter.cliente_id}
          </div>
        </>
      )}
    </div>
  )
}

function OrderBadge({ order }: { order: OrderItem }) {
  return (
    <div className="flex items-center gap-1.5 text-xs bg-gray-800/60 rounded px-2 py-1">
      <div
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: PRIORITY_COLOR[order.prioridad] }}
      />
      <span
        className="font-mono font-bold shrink-0"
        style={{ color: clientBg(order.cliente_id) }}
      >
        C{order.cliente_id}
      </span>
      <span className="text-base leading-none shrink-0">{dishEmoji(order.plato)}</span>
    </div>
  )
}
