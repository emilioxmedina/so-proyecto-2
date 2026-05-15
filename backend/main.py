"""
FastAPI server for the concurrent restaurant simulator.

Endpoints:
  POST /start   — launch simulation with given config
  POST /stop    — mark simulation as stopped
  GET  /status  — current simulation state + stats
  WS   /ws      — real-time event stream
"""

import asyncio
import json
import threading
import queue
import multiprocessing
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from models import StartConfig
from simulation import run_simulation, ESCENARIOS


# ── WebSocket connection manager ──────────────────────────────────────────────

class ConnectionManager:
    def __init__(self):
        self._connections: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self._connections.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self._connections:
            self._connections.remove(ws)

    async def broadcast(self, data: dict):
        msg = json.dumps(data, ensure_ascii=False)
        dead = []
        for ws in list(self._connections):
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


ws_manager = ConnectionManager()
_asyncio_queue: asyncio.Queue = None
_loop: asyncio.AbstractEventLoop = None


# ── Simulation state ──────────────────────────────────────────────────────────

sim_state = {
    "status": "idle",       # idle | running | finished
    "escenario": "Normal",
    "stats": {
        "atendidos": 0,
        "rechazados": 0,
        "completados": 0,
        "t_espera_prom": 0.0,
    },
}

_running = {
    "atendidos": 0,
    "rechazados": 0,
    "completados": 0,
    "espera_total": 0.0,
    "espera_count": 0,
}


def _reset_running():
    _running.update(atendidos=0, rechazados=0, completados=0,
                    espera_total=0.0, espera_count=0)
    sim_state["stats"] = {"atendidos": 0, "rechazados": 0,
                          "completados": 0, "t_espera_prom": 0.0}


def _snapshot_stats() -> dict:
    count = _running["espera_count"]
    return {
        "atendidos":   _running["atendidos"],
        "rechazados":  _running["rechazados"],
        "completados": _running["completados"],
        "t_espera_prom": round(_running["espera_total"] / count, 2) if count else 0.0,
    }


# ── Event reader thread ───────────────────────────────────────────────────────

def _event_reader(event_queue: multiprocessing.Queue):
    """Runs in a background thread; bridges multiprocessing.Queue → asyncio.Queue."""
    while True:
        try:
            event = event_queue.get(timeout=1)
        except queue.Empty:
            if sim_state["status"] != "running":
                break
            continue
        except Exception:
            break

        tipo    = event.get("tipo")
        payload = event.get("payload", {})

        # Accumulate stats; convert to stats_update for the frontend.
        if tipo == "stat":
            stype = payload.get("type")
            if stype == "atendido":
                _running["atendidos"] += 1
            elif stype == "rechazado":
                _running["rechazados"] += 1
            elif stype == "completado":
                _running["completados"] += 1
            elif stype == "espera":
                _running["espera_total"] += payload.get("t", 0)
                _running["espera_count"] += 1
            sim_state["stats"] = _snapshot_stats()
            asyncio.run_coroutine_threadsafe(
                _asyncio_queue.put({
                    "tipo": "stats_update",
                    "payload": sim_state["stats"],
                    "ts": event.get("ts", ""),
                }),
                _loop,
            )
            continue

        # Simulation finished — build summary and switch state.
        if tipo == "done":
            sim_state["status"] = "finished"
            stats = _snapshot_stats()
            sim_state["stats"] = stats
            asyncio.run_coroutine_threadsafe(
                _asyncio_queue.put({
                    "tipo": "summary",
                    "payload": {**stats, "escenario": sim_state["escenario"]},
                    "ts": datetime.now().strftime("%H:%M:%S.%f")[:-3],
                }),
                _loop,
            )
            break

        # Forward every other event to the frontend as-is.
        asyncio.run_coroutine_threadsafe(_asyncio_queue.put(event), _loop)


# ── Broadcast loop (asyncio task) ─────────────────────────────────────────────

async def _broadcast_loop():
    while True:
        event = await _asyncio_queue.get()
        await ws_manager.broadcast(event)


# ── App lifecycle ─────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _asyncio_queue, _loop
    _asyncio_queue = asyncio.Queue()
    _loop = asyncio.get_running_loop()
    asyncio.create_task(_broadcast_loop())
    yield


app = FastAPI(title="Simulador de Restaurante", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3015"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── REST endpoints ────────────────────────────────────────────────────────────

@app.post("/start")
async def start(config: StartConfig):
    if sim_state["status"] == "running":
        return {"error": "Simulation already running"}

    _reset_running()
    sim_state["status"] = "running"
    esc = ESCENARIOS.get(config.escenario, ESCENARIOS[0])
    sim_state["escenario"] = esc["nombre"]

    event_queue = multiprocessing.Queue()

    threading.Thread(
        target=_event_reader, args=(event_queue,), daemon=True,
    ).start()

    threading.Thread(
        target=run_simulation, args=(config.model_dump(), event_queue), daemon=True,
    ).start()

    return {"status": "started", "escenario": esc["nombre"]}


@app.post("/stop")
async def stop():
    sim_state["status"] = "idle"
    return {"status": "stopped"}


@app.post("/reset")
async def reset():
    if sim_state["status"] == "running":
        return {"error": "Cannot reset while running"}
    _reset_running()
    sim_state["status"] = "idle"
    return {"status": "idle"}


@app.get("/status")
async def status():
    return {
        "status":    sim_state["status"],
        "escenario": sim_state["escenario"],
        "stats":     sim_state["stats"],
        "escenarios": {str(k): v["nombre"] for k, v in ESCENARIOS.items()},
    }


# ── WebSocket ─────────────────────────────────────────────────────────────────

@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    # On connect / reconnect, immediately send the current state.
    await ws.send_text(json.dumps({
        "tipo": "init",
        "payload": {
            "status":    sim_state["status"],
            "escenario": sim_state["escenario"],
            "stats":     sim_state["stats"],
            "escenarios": {str(k): v["nombre"] for k, v in ESCENARIOS.items()},
        },
        "ts": datetime.now().strftime("%H:%M:%S.%f")[:-3],
    }, ensure_ascii=False))
    try:
        while True:
            await ws.receive_text()   # keep connection alive; client sends nothing
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)


# ── Entry point ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8081, reload=True)
