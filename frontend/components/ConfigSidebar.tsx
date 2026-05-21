"use client"

import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { SimConfig, SimStatus, Stats, ResourceStats } from "@/lib/useSimulation"

interface ConfigSidebarProps {
  config: SimConfig
  onConfigChange: (c: SimConfig) => void
  status: SimStatus
  escenarios: Record<string, string>
  stats: Stats
  resourceStats: ResourceStats
}

const SLIDERS = [
  { key: "num_mesas",    label: "Mesas",     min: 2,  max: 10 },
  { key: "num_clientes", label: "Clientes",  min: 3,  max: 15 },
  { key: "num_cocineros",label: "Cocineros", min: 1,  max: 5  },
  { key: "num_meseros",  label: "Meseros",   min: 1,  max: 4  },
] as const

export function ConfigSidebar({
  config, onConfigChange, status, escenarios, stats, resourceStats,
}: ConfigSidebarProps) {
  return (
    <div className="p-4 space-y-5">
      {/* Configuration — hidden while running or finished */}
      {status === "idle" && (
        <>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-widest text-gray-400 mb-3">
              Configuración
            </h2>
            <div className="space-y-4">
              {SLIDERS.map(({ key, label, min, max }) => (
                <SliderRow
                  key={key}
                  label={label}
                  value={config[key]}
                  min={min}
                  max={max}
                  disabled={false}
                  onChange={v => onConfigChange({ ...config, [key]: v })}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm text-gray-400 block mb-1.5">Escenario</label>
            <Select
              value={String(config.escenario)}
              onValueChange={v => onConfigChange({ ...config, escenario: Number(v) })}
            >
              <SelectTrigger className="bg-gray-800 border-gray-600 text-gray-200 text-sm h-9">
                <SelectValue>{escenarios[String(config.escenario)] ?? "Seleccionar…"}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-gray-800 border-gray-600 text-gray-200 text-sm">
                {Object.entries(escenarios).map(([id, name]) => (
                  <SelectItem key={id} value={id} className="text-sm hover:bg-gray-700 focus:bg-gray-700">
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {config.escenario === 5 && (
              <p className="text-xs text-purple-400 mt-1">
                Requiere ≥ 2 cocineros para el deadlock
              </p>
            )}
          </div>

          <Separator className="bg-gray-700" />
        </>
      )}

      {/* Client & dish stats */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-widest text-gray-400 mb-3">
          Estadísticas
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <StatCard label="Atendidos"   value={stats.atendidos}                color="text-green-400" />
          <StatCard label="Rechazados"  value={stats.rechazados}               color="text-red-400" />
          <StatCard label="Preparados"  value={resourceStats.platosPreparados} color="text-blue-400" />
          <StatCard label="Servidos"    value={resourceStats.platosServidos}   color="text-cyan-400" />
          <StatCard label="Espera prom" value={`${stats.t_espera_prom}s`}      color="text-amber-400" />
        </div>
      </div>

      <Separator className="bg-gray-700" />

      {/* Live resource usage */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-widest text-gray-400 mb-3">
          Recursos en vivo
        </h2>
        <div className="space-y-3">
          <ResourceBar
            label="Mesas"
            used={resourceStats.mesasOcupadas}
            total={resourceStats.mesasTotal}
            color="bg-blue-500"
          />
          <ResourceBar
            label="Cocineros activos"
            used={resourceStats.cocinosActivos}
            total={config.num_cocineros}
            color="bg-amber-500"
          />
          <ResourceBar
            label="Meseros activos"
            used={resourceStats.meserosActivos}
            total={config.num_meseros}
            color="bg-green-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 mt-3">
          <ResourceCount
            label="Fila entrada"
            value={resourceStats.clientesEsperando}
            icon="🚪"
            active={resourceStats.clientesEsperando > 0}
            activeColor="text-orange-400"
          />
          <ResourceCount
            label="Cola pedidos"
            value={resourceStats.pedidosEnCola}
            icon="📋"
            active={resourceStats.pedidosEnCola > 0}
            activeColor="text-orange-400"
          />
        </div>
      </div>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SliderRow({
  label, value, min, max, disabled, onChange,
}: {
  label: string; value: number; min: number; max: number
  disabled: boolean; onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-gray-400">{label}</span>
        <span className="font-mono font-semibold text-white">{value}</span>
      </div>
      <Slider
        min={min} max={max} step={1}
        value={[value]}
        onValueChange={(v) => onChange(Array.isArray(v) ? (v as number[])[0] : (v as number))}
        disabled={disabled}
        className={disabled ? "opacity-40 cursor-not-allowed" : ""}
      />
      <div className="flex justify-between text-xs text-gray-500 mt-0.5">
        <span>{min}</span><span>{max}</span>
      </div>
    </div>
  )
}

function StatCard({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="bg-gray-800 rounded p-2.5 text-center">
      <div className={`text-xl font-bold font-mono ${color}`}>{value}</div>
      <div className="text-xs text-gray-400 mt-0.5">{label}</div>
    </div>
  )
}

function ResourceBar({
  label, used, total, color,
}: { label: string; used: number; total: number; color: string }) {
  const pct = total > 0 ? Math.round((used / total) * 100) : 0
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-gray-400">{label}</span>
        <span className="font-mono text-gray-300">
          {used}<span className="text-gray-400">/{total}</span>
        </span>
      </div>
      <div className="h-2 bg-gray-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

function ResourceCount({
  label, value, icon, active, activeColor,
}: { label: string; value: number; icon: string; active: boolean; activeColor: string }) {
  return (
    <div className="bg-gray-800 rounded p-2.5 flex items-center gap-2">
      <span className="text-lg leading-none">{icon}</span>
      <div>
        <div className={`text-base font-bold font-mono ${active ? activeColor : "text-gray-400"}`}>
          {value}
        </div>
        <div className="text-xs text-gray-400 leading-tight">{label}</div>
      </div>
    </div>
  )
}
