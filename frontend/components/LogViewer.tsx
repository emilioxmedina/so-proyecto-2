"use client"

import { useEffect, useRef } from "react"
import { LogEntry } from "@/lib/useSimulation"

interface LogViewerProps {
  logs: LogEntry[]
}

const TYPE_COLORS: Record<string, string> = {
  cliente:      "text-blue-400",
  cocinero:     "text-amber-400",
  mesero:       "text-green-400",
  sem:          "text-orange-400",
  error:        "text-red-400",
  deadlock:     "text-purple-400",
  system:       "text-gray-400",
  stats_update: "text-gray-600",
  summary:      "text-cyan-400",
}

const TYPE_LABELS: Record<string, string> = {
  cliente:  "CLT",
  cocinero: "COC",
  mesero:   "MES",
  sem:      "SEM",
  error:    "ERR",
  deadlock: "DLK",
  system:   "SYS",
  summary:  "FIN",
}

function exportLogs(logs: LogEntry[]) {
  const lines = logs.map(l =>
    `[${l.ts}] [${l.tipo.toUpperCase().padEnd(8)}] PID:${l.pid ?? "----"}  ${l.msg}`
  )
  const blob = new Blob([lines.join("\n")], { type: "text/plain" })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement("a")
  a.href     = url
  a.download = `restaurant_log_${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

export function LogViewer({ logs }: LogViewerProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "instant" as ScrollBehavior })
  }, [logs.length])

  return (
    <div className="shrink-0 border-t border-gray-700 bg-gray-950">
      <div className="flex items-center justify-between px-4 py-1.5 border-b border-gray-800">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">
          Log del sistema ({logs.length})
        </span>
        <button
          onClick={() => exportLogs(logs)}
          disabled={logs.length === 0}
          className="text-[10px] text-gray-500 hover:text-gray-300 disabled:opacity-30 transition-colors px-2 py-0.5 rounded border border-gray-700 hover:border-gray-500"
        >
          ↓ Exportar .txt
        </button>
      </div>
      <div className="overflow-y-auto h-40 px-3 py-2 font-mono text-[11px] space-y-0.5">
        {logs.length === 0 && (
          <span className="text-gray-600 italic">Sin eventos todavía…</span>
        )}
        {logs.map(entry => (
          <div key={entry.id} className="flex items-start gap-2 leading-tight">
            <span className="text-gray-600 shrink-0">{entry.ts}</span>
            <span className={`shrink-0 w-7 text-center rounded-sm text-[9px] font-bold ${TYPE_COLORS[entry.tipo] ?? "text-gray-500"}`}>
              {TYPE_LABELS[entry.tipo] ?? entry.tipo.slice(0, 3).toUpperCase()}
            </span>
            {entry.pid && (
              <span className="text-gray-700 shrink-0 text-[9px]">P{entry.pid}</span>
            )}
            <span className={`${TYPE_COLORS[entry.tipo] ?? "text-gray-400"} break-words min-w-0`}>
              {entry.msg}
            </span>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
