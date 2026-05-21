"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SimStatus } from "@/lib/useSimulation"

interface TopBarProps {
  status: SimStatus
  connected: boolean
  escenario: string
  onStart: () => void
  onStop: () => void
}

export function TopBar({ status, connected, escenario, onStart, onStop }: TopBarProps) {
  return (
    <header className="flex items-center justify-between px-5 py-3 bg-gray-900 border-b border-gray-700 shrink-0">
      <div className="flex items-center gap-3">
        <span className="text-lg font-bold tracking-tight">🍽️ Restaurante Concurrente</span>
        {status !== "idle" && (
          <Badge variant="outline" className="text-sm border-gray-600 text-gray-300">
            {escenario}
          </Badge>
        )}
        <span
          className={`w-2 h-2 rounded-full ${connected ? "bg-green-500" : "bg-red-500"}`}
          title={connected ? "Conectado al backend" : "Sin conexión"}
        />
      </div>

      <div className="flex items-center gap-2">
        <span className={`text-sm font-mono px-2 py-1 rounded ${
          status === "running"  ? "bg-green-900/40 text-green-400" :
          status === "finished" ? "bg-blue-900/40 text-blue-400"   :
                                  "bg-gray-800 text-gray-500"
        }`}>
          {status === "running" ? "● CORRIENDO" : status === "finished" ? "■ TERMINADO" : "○ LISTO"}
        </span>

        {status === "running" ? (
          <Button size="sm" variant="destructive" onClick={onStop}>
            ■ Detener
          </Button>
        ) : (
          <Button
            size="sm"
            className="bg-green-700 hover:bg-green-600 text-white"
            onClick={onStart}
          >
            ▶ Iniciar
          </Button>
        )}
      </div>
    </header>
  )
}
