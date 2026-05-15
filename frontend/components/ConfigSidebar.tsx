"use client"

import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { SimConfig, SimStatus, Stats } from "@/lib/useSimulation"

interface ConfigSidebarProps {
  config: SimConfig
  onConfigChange: (c: SimConfig) => void
  status: SimStatus
  escenarios: Record<string, string>
  stats: Stats
}

const SLIDERS = [
  { key: "num_mesas",    label: "Mesas",     min: 2,  max: 10, color: "bg-blue-500" },
  { key: "num_clientes", label: "Clientes",  min: 3,  max: 15, color: "bg-purple-500" },
  { key: "num_cocineros",label: "Cocineros", min: 1,  max: 5,  color: "bg-amber-500" },
  { key: "num_meseros",  label: "Meseros",   min: 1,  max: 4,  color: "bg-green-500" },
] as const

export function ConfigSidebar({
  config, onConfigChange, status, escenarios, stats,
}: ConfigSidebarProps) {
  const disabled = status === "running"

  return (
    <div className="p-4 space-y-5">
      {/* Configuration */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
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
              disabled={disabled}
              onChange={v => onConfigChange({ ...config, [key]: v })}
            />
          ))}
        </div>
      </div>

      {/* Scenario selector */}
      <div>
        <label className="text-xs text-gray-400 block mb-1.5">Escenario</label>
        <Select
          value={String(config.escenario)}
          onValueChange={v => onConfigChange({ ...config, escenario: Number(v) })}
          disabled={disabled}
        >
          <SelectTrigger className="bg-gray-800 border-gray-600 text-gray-200 text-xs h-8">
            <SelectValue>{escenarios[String(config.escenario)] ?? "Seleccionar…"}</SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-gray-800 border-gray-600 text-gray-200 text-xs">
            {Object.entries(escenarios).map(([id, name]) => (
              <SelectItem key={id} value={id} className="text-xs hover:bg-gray-700 focus:bg-gray-700">
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {config.escenario === 5 && (
          <p className="text-[10px] text-purple-400 mt-1">
            Requiere ≥ 2 cocineros para el deadlock
          </p>
        )}
      </div>

      <Separator className="bg-gray-700" />

      {/* Live stats */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 mb-3">
          Estadísticas en vivo
        </h2>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <StatCard label="Atendidos"  value={stats.atendidos}  color="text-green-400" />
          <StatCard label="Rechazados" value={stats.rechazados} color="text-red-400" />
          <StatCard label="Completados" value={stats.completados} color="text-blue-400" />
          <StatCard label="Espera prom" value={`${stats.t_espera_prom}s`} color="text-amber-400" />
        </div>
      </div>
    </div>
  )
}

function SliderRow({
  label, value, min, max, disabled, onChange,
}: {
  label: string; value: number; min: number; max: number
  disabled: boolean; onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="flex justify-between text-xs mb-1.5">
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
      <div className="flex justify-between text-[10px] text-gray-600 mt-0.5">
        <span>{min}</span><span>{max}</span>
      </div>
    </div>
  )
}

function StatCard({ label, value, color }: { label: string; value: number | string; color: string }) {
  return (
    <div className="bg-gray-800 rounded p-2 text-center">
      <div className={`text-lg font-bold font-mono ${color}`}>{value}</div>
      <div className="text-[10px] text-gray-500">{label}</div>
    </div>
  )
}
