"use client"

import { Stats } from "@/lib/useSimulation"
import { Button } from "@/components/ui/button"

interface SummaryOverlayProps {
  summary: (Stats & { escenario: string }) | null
  onReset: () => void
}

export function SummaryOverlay({ summary, onReset }: SummaryOverlayProps) {
  if (!summary) return null

  const total = summary.atendidos + summary.rechazados
  const pct   = total > 0 ? Math.round((summary.atendidos / total) * 100) : 0

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-gray-950/90 backdrop-blur-sm">
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-8 w-full max-w-sm shadow-2xl space-y-5">
        <div className="text-center">
          <div className="text-3xl mb-1">🍽️</div>
          <h2 className="text-lg font-bold text-white">Simulación completada</h2>
          <p className="text-xs text-gray-500 mt-1">{summary.escenario}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SumCard label="Atendidos"   value={summary.atendidos}   color="text-green-400" />
          <SumCard label="Rechazados"  value={summary.rechazados}  color="text-red-400" />
          <SumCard label="Completados" value={summary.completados} color="text-blue-400" />
          <SumCard label="Espera prom" value={`${summary.t_espera_prom}s`} color="text-amber-400" />
        </div>

        <div className="text-center">
          <p className="text-xs text-gray-500 mb-1">Tasa de éxito</p>
          <div className="w-full bg-gray-800 rounded-full h-2">
            <div
              className="bg-green-500 h-2 rounded-full transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">{pct}% clientes servidos</p>
        </div>

        <Button
          className="w-full bg-green-700 hover:bg-green-600 text-white"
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
    <div className="bg-gray-800 rounded-lg p-3 text-center">
      <div className={`text-2xl font-bold font-mono ${color}`}>{value}</div>
      <div className="text-[11px] text-gray-500 mt-0.5">{label}</div>
    </div>
  )
}
