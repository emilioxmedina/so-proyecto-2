# Restaurante Concurrente

A concurrent restaurant simulator built for an Operating Systems course. It demonstrates core OS concepts — `fork`, semaphores, mutexes, inter-process communication, and deadlock detection/resolution — through a real-time visual interface.

## How it works

Three independent OS processes are forked at simulation start:

| Process | Role |
|---|---|
| **proceso_clientes** | Spawns one thread per client; each acquires `sem_mesas` (counting semaphore) to sit |
| **proceso_cocina** | Cook threads poll a priority queue (`ALTA → MEDIA → BAJA`) and cook dishes |
| **proceso_servicio** | Waiter threads pick up finished dishes and deliver them to waiting clients |

Cross-process communication uses `multiprocessing.Queue` and `multiprocessing.Semaphore`. The backend streams every state change to the frontend over a WebSocket, which drives a live bird's-eye restaurant view.

### Synchronization primitives used

- `sem_mesas` — counting semaphore controlling available tables
- `sem_espacio_cocina` — limits concurrent cooking slots (capacity 5)
- `ColaConPrioridad` — three sub-queues sorted by priority; producers block when full
- `evento_listo` — `multiprocessing.Event` used by waiters to unblock a waiting client after delivery

### Scenarios

| # | Name | What it stresses |
|---|---|---|
| 0 | Normal | Baseline |
| 1 | Cocina lenta | Cook time +30 s, tight plate timeout — tests queue saturation |
| 2 | Meseros lentos | Delivery time +15 s — tests plate-ready queue buildup |
| 3 | Clientes en ráfaga | Clients arrive all at once — tests semaphore contention |
| 4 | Clientes comen lento | Eating time +25 s, table timeout 3 s — tables stay blocked |
| 5 | Deadlock | Cooks acquire `sem_A`/`sem_B` in opposite order → circular wait; resolved via preemption |

## Stack

- **Backend** — Python, FastAPI, WebSockets, `multiprocessing`, `threading`
- **Frontend** — Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui

## Project structure

```
proyecto2/
├── backend/
│   ├── main.py          # FastAPI app, WebSocket hub, asyncio ↔ multiprocessing bridge
│   ├── simulation.py    # Fork logic, semaphores, all process/thread workers
│   ├── models.py        # Pydantic models for config and events
│   └── requirements.txt
└── frontend/
    ├── app/page.tsx           # Root layout, wires everything together
    ├── components/
    │   ├── RestaurantMap.tsx  # Bird's-eye live view (entrance, tables, kitchen)
    │   ├── ConfigSidebar.tsx  # Sliders, scenario picker, live resource stats
    │   ├── LogViewer.tsx      # Raw event log
    │   ├── ExplanationPanel.tsx # Human-readable description of the last event
    │   └── SummaryOverlay.tsx # End-of-simulation summary modal
    └── lib/useSimulation.ts   # Central state hook, WebSocket consumer
```

## Running locally

**Requirements:** Python 3.10+, Node.js 18+

**Backend**
```bash
cd backend && python3 -m uvicorn main:app --host 0.0.0.0 --port 8081 --reload
```

**Frontend** (separate terminal)
```bash
cd frontend && npm run dev
```

**Open** `http://localhost:3015`

## Using the simulator

1. Set the number of tables, clients, cooks, and waiters with the sliders.
2. Pick a scenario from the dropdown.
3. Press **▶ Iniciar** — the three processes fork and the restaurant comes to life.
4. Watch clients queue at the entrance, get seated, receive their food, and leave.
5. The **Estado actual** bar at the bottom explains each event in OS terms.
6. Press **■ Detener** at any time, or wait for all clients to finish — a summary modal appears.
7. Press **Nueva simulación** to reset and try a different scenario.

---

# Restaurante Concurrente

Simulador de un restaurante concurrente construido para un curso de Sistemas Operativos. Demuestra conceptos clave del SO — `fork`, semáforos, mutexes, comunicación entre procesos y detección/resolución de deadlocks — a través de una interfaz visual en tiempo real.

## Cómo funciona

Al iniciar la simulación se hace `fork` a tres procesos independientes del SO:

| Proceso | Rol |
|---|---|
| **proceso_clientes** | Lanza un hilo por cliente; cada uno adquiere `sem_mesas` (semáforo contador) para sentarse |
| **proceso_cocina** | Hilos de cocineros consultan una cola de prioridad (`ALTA → MEDIA → BAJA`) y preparan platos |
| **proceso_servicio** | Hilos de meseros recogen los platos listos y los entregan a los clientes en espera |

La comunicación entre procesos usa `multiprocessing.Queue` y `multiprocessing.Semaphore`. El backend transmite cada cambio de estado al frontend por WebSocket, lo que impulsa la vista en planta del restaurante en vivo.

### Primitivas de sincronización utilizadas

- `sem_mesas` — semáforo contador que controla las mesas disponibles
- `sem_espacio_cocina` — limita los slots de cocina concurrentes (capacidad 5)
- `ColaConPrioridad` — tres sub-colas ordenadas por prioridad; los productores se bloquean cuando están llenas
- `evento_listo` — `multiprocessing.Event` que usa el mesero para desbloquear al cliente tras la entrega

### Escenarios

| # | Nombre | Qué pone a prueba |
|---|---|---|
| 0 | Normal | Línea base |
| 1 | Cocina lenta | Tiempo de cocción +30 s, timeout ajustado — prueba saturación de cola |
| 2 | Meseros lentos | Tiempo de entrega +15 s — prueba acumulación en cola de platos listos |
| 3 | Clientes en ráfaga | Todos los clientes llegan a la vez — prueba contención del semáforo |
| 4 | Clientes comen lento | Tiempo de comida +25 s, timeout de mesa 3 s — las mesas permanecen bloqueadas |
| 5 | Deadlock | Los cocineros adquieren `sem_A`/`sem_B` en orden inverso → espera circular; se resuelve con preemption |

## Tecnologías

- **Backend** — Python, FastAPI, WebSockets, `multiprocessing`, `threading`
- **Frontend** — Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui

## Estructura del proyecto

```
proyecto2/
├── backend/
│   ├── main.py          # App FastAPI, hub de WebSocket, puente asyncio ↔ multiprocessing
│   ├── simulation.py    # Lógica de fork, semáforos, todos los workers de procesos/hilos
│   ├── models.py        # Modelos Pydantic para configuración y eventos
│   └── requirements.txt
└── frontend/
    ├── app/page.tsx           # Layout raíz, conecta todo
    ├── components/
    │   ├── RestaurantMap.tsx  # Vista en planta en vivo (entrada, mesas, cocina)
    │   ├── ConfigSidebar.tsx  # Sliders, selector de escenario, estadísticas de recursos en vivo
    │   ├── LogViewer.tsx      # Log de eventos sin procesar
    │   ├── ExplanationPanel.tsx # Descripción legible del último evento
    │   └── SummaryOverlay.tsx # Modal de resumen al final de la simulación
    └── lib/useSimulation.ts   # Hook de estado central, consumidor de WebSocket
```

## Ejecución local

**Requisitos:** Python 3.10+, Node.js 18+

**Backend**
```bash
cd backend && python3 -m uvicorn main:app --host 0.0.0.0 --port 8081 --reload
```

**Frontend** (terminal separada)
```bash
cd frontend && npm run dev
```

**Abrir** `http://localhost:3015`

## Uso del simulador

1. Ajusta el número de mesas, clientes, cocineros y meseros con los sliders.
2. Selecciona un escenario del menú desplegable.
3. Presiona **▶ Iniciar** — los tres procesos hacen fork y el restaurante cobra vida.
4. Observa cómo los clientes hacen fila en la entrada, se sientan, reciben su comida y se van.
5. La barra **Estado actual** en la parte inferior explica cada evento en términos del SO.
6. Presiona **■ Detener** en cualquier momento, o espera a que terminen todos los clientes — aparece un modal de resumen.
7. Presiona **Nueva simulación** para reiniciar y probar un escenario diferente.
