"use client"

import { useSimulation } from "@/lib/useSimulation"
import { TopBar }          from "@/components/TopBar"
import { RestaurantMap }   from "@/components/RestaurantMap"
import { ConfigSidebar }   from "@/components/ConfigSidebar"
import { ExplanationPanel }from "@/components/ExplanationPanel"
import { LogViewer }       from "@/components/LogViewer"
import { SummaryOverlay }  from "@/components/SummaryOverlay"

export default function Page() {
  const sim = useSimulation()

  return (
    <div className="h-screen flex flex-col bg-gray-950 text-white overflow-hidden">
      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <TopBar
        status={sim.status}
        connected={sim.connected}
        escenario={sim.escenario}
        onStart={sim.start}
        onStop={sim.stop}
      />

      {/* ── Main content ─────────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">

        {/* Simulation area ── left column */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5 relative">
          <RestaurantMap
            mesas={sim.mesas}
            cocineros={sim.cocineros}
            meseros={sim.meseros}
            status={sim.status}
            waitingClients={sim.waitingClients}
            cola={sim.cola}
          />

          {/* Summary overlay when simulation ends */}
          <SummaryOverlay summary={sim.summary} resourceStats={sim.resourceStats} onReset={sim.reset} />
        </div>

        {/* Config + stats ── right sidebar */}
        <div className="w-72 border-l border-gray-700 overflow-y-auto shrink-0">
          <ConfigSidebar
            config={sim.config}
            onConfigChange={sim.setConfig}
            status={sim.status}
            escenarios={sim.escenarios}
            stats={sim.stats}
            resourceStats={sim.resourceStats}
          />
        </div>
      </div>

      {/* ── Explanation bar ──────────────────────────────────────────────────── */}
      <ExplanationPanel
        lastEvent={sim.lastEvent}
        status={sim.status}
        deadlockState={sim.deadlockState}
        stats={sim.stats}
      />

      {/* ── Log ─────────────────────────────────────────────────────────────── */}
      <LogViewer logs={sim.logs} />
    </div>
  )
}
