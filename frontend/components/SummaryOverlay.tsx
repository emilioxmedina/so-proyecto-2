"use client"

import { Stats, ResourceStats } from "@/lib/useSimulation"
import { Button } from "@/components/ui/button"

interface SummaryOverlayProps {
  summary: (Stats & { escenario: string }) | null
  resourceStats: ResourceStats
  onReset: () => void
}

export function SummaryOverlay({ summary, resourceStats, onReset }: SummaryOverlayProps) {
  if (!summary) return null

  const total = summary.atendidos + summary.rechazados
  const pct   = total > 0 ? Math.round((summary.atendidos / total) * 100) : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 backdrop-blur-sm">
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-8 w-full max-w-lg shadow-2xl space-y-6">
        <div className="text-center">
          <div className="text-5xl mb-2">🍽️</div>
          <h2 className="text-2xl font-bold text-white">Simulación completada</h2>
          <p className="text-sm text-gray-400 mt-1">{summary.escenario}</p>
        </div>

        {/* Client stats */}
        <div className="grid grid-cols-3 gap-3">
          <SumCard label="Atendidos"   value={summary.atendidos}              color="text-green-400" />
          <SumCard label="Rechazados"  value={summary.rechazados}             color="text-red-400" />
          <SumCard label="Espera prom" value={`${summary.t_espera_prom}s`}   color="text-amber-400" />
          <SumCard label="Preparados"  value={resourceStats.platosPreparados} color="text-blue-400" />
          <SumCard label="Servidos"    value={resourceStats.platosServidos}   color="text-cyan-400" />
        </div>

        {/* Success rate */}
        <div className="text-center">
          <p className="text-sm text-gray-400 mb-1.5">Tasa de éxito</p>
          <div className="w-full bg-gray-800 rounded-full h-3">
            <div
              className="bg-green-500 h-3 rounded-full transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-sm text-gray-300 mt-1.5 font-semibold">{pct}% clientes servidos</p>
        </div>

        {/* Resource usage summary */}
        <div className="border border-gray-700 rounded-lg p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">
            Recursos utilizados
          </p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2">
            <ResourceRow icon="🪑" label="Mesas configuradas" value={resourceStats.mesasTotal} />
            <ResourceRow icon="📋" label="Pedidos en cola"    value={resourceStats.pedidosEnCola} />
            <ResourceRow icon="👨‍🍳" label="Cocineros activos" value={resourceStats.cocinosActivos} />
            <ResourceRow icon="🛎️" label="Meseros activos"   value={resourceStats.meserosActivos} />
          </div>
        </div>

        <Button
          className="w-full bg-green-700 hover:bg-green-600 text-white text-base py-5"
          onClick={onReset}
        >
          Nueva simulación
        </Button>
      </div>
    </div>
  )
}

function SumCard({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="bg-gray-800 rounded-lg p-4 text-center">
      <div className={`text-3xl font-bold font-mono ${color}`}>{value}</div>
      <div className="text-sm text-gray-400 mt-1">{label}</div>
    </div>
  )
}

function ResourceRow({ icon, label, value }: { icon: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-base leading-none">{icon}</span>
      <span className="text-gray-400 flex-1">{label}</span>
      <span className="font-mono font-semibold text-gray-200 text-base">{value}</span>
    </div>
  )
}
