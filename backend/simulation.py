"""
Simulation engine for the concurrent restaurant.

Architecture:
  run_simulation()  ← called in a background thread from main.py
    ├── multiprocessing.Process → proceso_clientes  (fork, own PID)
    │     └── threading.Thread × N  (one per client)
    ├── multiprocessing.Process → proceso_cocina    (fork, own PID)
    │     └── threading.Thread × M  (one per cook)
    └── multiprocessing.Process → proceso_servicio  (fork, own PID)
          └── threading.Thread × K  (one per waiter)

All cross-process communication uses multiprocessing.Queue / Semaphore.
Events are pushed to event_queue and forwarded to WebSocket clients by main.py.
"""

import multiprocessing
import threading
import time
import random
import queue
import os
from datetime import datetime

PLATOS = [
    "Pasta Carbonara", "Pollo a la Plancha", "Sopa de Tomate",
    "Filete de Res", "Ensalada César", "Pizza Margarita",
    "Tacos de Carne", "Salmón al Horno", "Risotto", "Hamburguesa",
]

CAP_COCINA = 5
DEADLOCK_TIMEOUT = 4   # seconds before a blocked cook declares deadlock

ESCENARIOS = {
    0: {"nombre": "Normal",                    "extra_cocinar": 0,  "extra_entrega": 0,  "pausa_llegada": 0.7, "extra_comer": 0,  "timeout_mesa": None, "timeout_cola": 10, "timeout_plato": 60},
    1: {"nombre": "Cocina lenta",        "extra_cocinar": 30, "extra_entrega": 0,  "pausa_llegada": 0.2, "extra_comer": 0,  "timeout_mesa": None, "timeout_cola": 0,  "timeout_plato": 15},
    2: {"nombre": "Meseros lentos",      "extra_cocinar": 0,  "extra_entrega": 15, "pausa_llegada": 0.7, "extra_comer": 0,  "timeout_mesa": None, "timeout_cola": 10, "timeout_plato": 20},
    3: {"nombre": "Clientes en ráfaga",  "extra_cocinar": 0,  "extra_entrega": 0,  "pausa_llegada": 0.0, "extra_comer": 0,  "timeout_mesa": 3,    "timeout_cola": 10, "timeout_plato": 60},
    4: {"nombre": "Clientes comen lento","extra_cocinar": 0,  "extra_entrega": 0,  "pausa_llegada": 0.3, "extra_comer": 25, "timeout_mesa": 3,    "timeout_cola": 10, "timeout_plato": 60},
    5: {"nombre": "Deadlock",            "extra_cocinar": 0,  "extra_entrega": 0,  "pausa_llegada": 0.8, "extra_comer": 0,  "timeout_mesa": None, "timeout_cola": 10, "timeout_plato": 120},
}


# ── Priority order queue ──────────────────────────────────────────────────────

def _assign_priority() -> str:
    # Weighted: ALTA 20%, MEDIA 40%, BAJA 40%
    return random.choices(["ALTA", "MEDIA", "BAJA"], weights=[2, 4, 4])[0]


class ColaConPrioridad:
    """
    Three multiprocessing.Queue objects (one per priority level).
    Producers put into the queue matching the order's priority.
    Consumers call get_priority() which checks ALTA → MEDIA → BAJA.
    """

    def __init__(self, maxsize: int = 1):
        self._alta  = multiprocessing.Queue(maxsize=maxsize)
        self._media = multiprocessing.Queue(maxsize=maxsize)
        self._baja  = multiprocessing.Queue(maxsize=maxsize)
        self._ordered = [self._alta, self._media, self._baja]
        self._by_name = {"ALTA": self._alta, "MEDIA": self._media, "BAJA": self._baja}

    def put(self, pedido: dict, timeout=None):
        q = self._by_name[pedido.get("prioridad", "MEDIA")]
        if timeout == 0:
            q.put_nowait(pedido)
        elif timeout is None:
            q.put(pedido)
        else:
            q.put(pedido, timeout=timeout)

    def put_nowait(self, pedido: dict):
        self.put(pedido, timeout=0)

    def get_priority(self, stop_event, poll_interval: float = 0.05):
        """Block until an item is available (ALTA first), or stop_event fires."""
        while not stop_event.is_set():
            for q in self._ordered:
                try:
                    return q.get_nowait()
                except queue.Empty:
                    pass
            time.sleep(poll_interval)
        return None

    def qsize(self) -> int:
        try:
            return sum(q.qsize() for q in self._ordered)
        except Exception:
            return -1


# ── Deadlock helper ───────────────────────────────────────────────────────────

def _cook_deadlock(cid: int, sem_A, sem_B, event_queue):
    """
    Classic circular-wait deadlock between cook 1 (A→B) and cook 2 (B→A).
    If blocked for DEADLOCK_TIMEOUT seconds, the cook self-reports the deadlock,
    releases its held resource (preemption), then retries with canonical A→B order.
    Only triggers once per cook (called only for the first order of cooks 1 and 2).
    """
    is_odd = (cid % 2 == 1)
    first,  first_name  = (sem_A, "recurso_A") if is_odd else (sem_B, "recurso_B")
    second, second_name = (sem_B, "recurso_B") if is_odd else (sem_A, "recurso_A")

    _emit(event_queue, "deadlock", {
        "msg": f"Cocinero {cid} intenta adquirir {first_name}",
        "cocinero_id": cid, "recurso": first_name, "estado": "intentando",
    })
    first.acquire()
    _emit(event_queue, "deadlock", {
        "msg": f"Cocinero {cid} adquirió {first_name}",
        "cocinero_id": cid, "recurso": first_name, "estado": "adquirido",
    })

    time.sleep(1.5)   # force interleaving so both cooks hold one resource each

    _emit(event_queue, "deadlock", {
        "msg": f"Cocinero {cid} intenta adquirir {second_name} [¿deadlock?]",
        "cocinero_id": cid, "recurso": second_name, "estado": "esperando",
    })

    got = second.acquire(timeout=DEADLOCK_TIMEOUT)

    if not got:
        # ── Deadlock detected ────────────────────────────────────────────────
        _emit(event_queue, "deadlock", {
            "msg": (f"DEADLOCK DETECTADO — Cocinero {cid} bloqueado: "
                    f"tiene {first_name}, espera {second_name}"),
            "cocinero_id": cid, "estado": "detected",
        })
        first.release()
        _emit(event_queue, "deadlock", {
            "msg": (f"DEADLOCK RESUELTO — Cocinero {cid} liberó {first_name} "
                    f"(preemption) → reintenta con orden canónico A→B"),
            "cocinero_id": cid, "estado": "resolved",
        })
        time.sleep(0.3 + random.random() * 0.4)   # small backoff before retry
        sem_A.acquire()
        sem_B.acquire()

    # Both resources held (either via fast path or canonical retry).
    # Release in reverse order after the caller finishes cooking.
    sem_B.release()
    sem_A.release()


# ── Event helpers ─────────────────────────────────────────────────────────────

def _emit(eq, tipo: str, payload: dict):
    eq.put({
        "tipo": tipo,
        "payload": payload,
        "ts": datetime.now().strftime("%H:%M:%S.%f")[:-3],
        "pid": os.getpid(),
    })


# ── Proceso Clientes ──────────────────────────────────────────────────────────

def proceso_clientes(cfg, sem_mesas, cola_pedidos, cola_notificaciones, event_queue):
    pid = os.getpid()
    _emit(event_queue, "system", {
        "msg": f"Proceso Clientes iniciado [PID {pid}]",
        "proceso": "clientes", "pid": pid,
    })

    # Local threading.Events — safe because all clients run in this same process.
    notify_events: dict[int, threading.Event] = {}

    def notification_listener():
        while True:
            try:
                cid = cola_notificaciones.get(timeout=1)
                if cid == -1:
                    break
                ev = notify_events.get(cid)
                if ev:
                    ev.set()
            except queue.Empty:
                pass

    def cliente(cid: int, plato: str):
        t_llegada = time.time()
        hilo = threading.current_thread().name
        _emit(event_queue, "cliente", {
            "msg": f"Cliente {cid:02d} llega",
            "cliente_id": cid, "estado": "llegando", "hilo": hilo,
        })

        timeout_mesa = cfg.get("timeout_mesa")
        if timeout_mesa:
            obtuvo = sem_mesas.acquire(timeout=timeout_mesa)
        else:
            sem_mesas.acquire()
            obtuvo = True

        if not obtuvo:
            _emit(event_queue, "error", {
                "msg": f"Cliente {cid:02d} rechazado: sin mesa disponible",
                "cliente_id": cid, "razon": "sin_mesa",
            })
            _emit(event_queue, "stat", {"type": "rechazado"})
            return

        t_espera = round(time.time() - t_llegada, 2)
        _emit(event_queue, "sem", {
            "msg": f"Cliente {cid:02d} obtuvo mesa (espera: {t_espera}s)",
            "accion": "ACQUIRE", "recurso": "sem_mesas",
            "cliente_id": cid, "t_espera": t_espera,
        })
        prioridad = _assign_priority()
        _emit(event_queue, "cliente", {
            "msg": f"Cliente {cid:02d} se sienta → pide: {plato} [{prioridad}]",
            "cliente_id": cid, "plato": plato, "prioridad": prioridad, "estado": "sentado",
        })
        _emit(event_queue, "stat", {"type": "espera", "t": t_espera})

        pedido = {"cliente_id": cid, "plato": plato, "prioridad": prioridad}
        try:
            timeout_cola = cfg.get("timeout_cola", 10)
            if timeout_cola == 0:
                cola_pedidos.put_nowait(pedido)
            else:
                cola_pedidos.put(pedido, timeout=timeout_cola)
            _emit(event_queue, "sem", {
                "msg": f"Cliente {cid:02d} puso '{plato}' [{prioridad}] en cola_pedidos",
                "accion": "PUT", "recurso": "cola_pedidos",
                "cliente_id": cid, "plato": plato, "prioridad": prioridad,
            })
        except queue.Full:
            _emit(event_queue, "error", {
                "msg": f"Cliente {cid:02d} rechazado: cola_pedidos llena",
                "cliente_id": cid, "razon": "cola_llena",
            })
            _emit(event_queue, "stat", {"type": "rechazado"})
            sem_mesas.release()
            return

        ev = threading.Event()
        notify_events[cid] = ev
        timeout_plato = cfg.get("timeout_plato", 60)
        _emit(event_queue, "sem", {
            "msg": f"Cliente {cid:02d} espera plato (timeout: {timeout_plato}s)",
            "accion": "WAIT", "recurso": "evento_listo",
            "cliente_id": cid,
        })
        got_food = ev.wait(timeout=timeout_plato)

        if not got_food:
            _emit(event_queue, "error", {
                "msg": f"Cliente {cid:02d} rechazado: plato no llegó en {timeout_plato}s",
                "cliente_id": cid, "razon": "timeout_plato",
            })
            _emit(event_queue, "stat", {"type": "rechazado"})
            sem_mesas.release()
            return

        t_comer = random.uniform(2, 3) + cfg.get("extra_comer", 0)
        _emit(event_queue, "cliente", {
            "msg": f"Cliente {cid:02d} comiendo '{plato}' ({t_comer:.1f}s)",
            "cliente_id": cid, "plato": plato, "estado": "comiendo",
        })
        time.sleep(t_comer)

        sem_mesas.release()
        _emit(event_queue, "sem", {
            "msg": f"Cliente {cid:02d} libera mesa",
            "accion": "RELEASE", "recurso": "sem_mesas", "cliente_id": cid,
        })
        _emit(event_queue, "cliente", {
            "msg": f"Cliente {cid:02d} se va",
            "cliente_id": cid, "estado": "fue",
        })
        _emit(event_queue, "stat", {"type": "atendido"})

    notif_thread = threading.Thread(target=notification_listener, daemon=True)
    notif_thread.start()

    pausa = cfg.get("pausa_llegada", 0.5)
    client_threads = []
    for i in range(1, cfg["num_clientes"] + 1):
        plato = random.choice(PLATOS)
        t = threading.Thread(target=cliente, args=(i, plato), name=f"Cliente-{i:02d}")
        t.start()
        client_threads.append(t)
        time.sleep(pausa)

    for t in client_threads:
        t.join()

    cola_notificaciones.put(-1)
    notif_thread.join(timeout=3)

    _emit(event_queue, "system", {
        "msg": f"Proceso Clientes terminado [PID {pid}]",
        "proceso": "clientes", "pid": pid, "done": True,
    })


# ── Proceso Cocina ────────────────────────────────────────────────────────────

def proceso_cocina(cfg, sem_espacio_cocina, cola_pedidos, cola_comida,
                   event_queue, stop_event, sem_A=None, sem_B=None):
    pid      = os.getpid()
    escenario = cfg.get("escenario", 0)
    modo     = "DEADLOCK MODE" if escenario == 5 else "normal"
    _emit(event_queue, "system", {
        "msg": f"Proceso Cocina [{modo}] iniciado [PID {pid}]",
        "proceso": "cocina", "pid": pid,
    })

    def cocinero(cid: int):
        hilo = threading.current_thread().name
        _emit(event_queue, "cocinero", {
            "msg": f"Cocinero {cid} listo",
            "cocinero_id": cid, "estado": "listo", "hilo": hilo,
        })

        # Deadlock triggered only once, only for the first two cooks in ESC-5.
        trigger_deadlock = (escenario == 5 and sem_A is not None and cid <= 2)
        first_order = True

        while True:
            pedido = cola_pedidos.get_priority(stop_event)
            if pedido is None:
                break

            cid_cli   = pedido["cliente_id"]
            plato     = pedido["plato"]
            prioridad = pedido.get("prioridad", "MEDIA")

            _emit(event_queue, "sem", {
                "msg": f"Cocinero {cid} tomó pedido [{prioridad}] de Cliente {cid_cli:02d}",
                "accion": "GET", "recurso": "cola_pedidos",
                "cocinero_id": cid, "cliente_id": cid_cli, "prioridad": prioridad,
            })

            # ESC-5: demonstrate deadlock on the first pedido of cooks 1 and 2.
            if trigger_deadlock and first_order:
                first_order = False
                _cook_deadlock(cid, sem_A, sem_B, event_queue)

            sem_espacio_cocina.acquire()
            _emit(event_queue, "sem", {
                "msg": f"Cocinero {cid} toma slot de cocina",
                "accion": "ACQUIRE", "recurso": "sem_espacio_cocina",
                "cocinero_id": cid,
            })
            _emit(event_queue, "cocinero", {
                "msg": f"Cocinero {cid} cocina '{plato}' [{prioridad}] para Cliente {cid_cli:02d}",
                "cocinero_id": cid, "cliente_id": cid_cli, "plato": plato,
                "prioridad": prioridad, "estado": "cocinando",
            })

            t = random.uniform(2, 4) + cfg.get("extra_cocinar", 0)
            time.sleep(t)

            sem_espacio_cocina.release()
            _emit(event_queue, "sem", {
                "msg": f"Cocinero {cid} libera slot de cocina",
                "accion": "RELEASE", "recurso": "sem_espacio_cocina",
                "cocinero_id": cid,
            })
            _emit(event_queue, "cocinero", {
                "msg": f"Cocinero {cid}: '{plato}' [{prioridad}] listo [{t:.1f}s]",
                "cocinero_id": cid, "cliente_id": cid_cli, "plato": plato,
                "prioridad": prioridad, "estado": "listo", "t_cocina": round(t, 1),
            })
            _emit(event_queue, "stat", {"type": "completado"})
            cola_comida.put(pedido)

        _emit(event_queue, "cocinero", {
            "msg": f"Cocinero {cid} cierra turno",
            "cocinero_id": cid, "estado": "cerrado",
        })

    hilos = [
        threading.Thread(target=cocinero, args=(i,), name=f"Cocinero-{i}")
        for i in range(1, cfg["num_cocineros"] + 1)
    ]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()

    _emit(event_queue, "system", {
        "msg": f"Proceso Cocina terminado [PID {pid}]",
        "proceso": "cocina", "pid": pid, "done": True,
    })


# ── Proceso Servicio ──────────────────────────────────────────────────────────

def proceso_servicio(cfg, cola_comida, cola_notificaciones, event_queue, stop_event):
    pid = os.getpid()
    _emit(event_queue, "system", {
        "msg": f"Proceso Servicio iniciado [PID {pid}]",
        "proceso": "servicio", "pid": pid,
    })

    def mesero(mid: int):
        hilo = threading.current_thread().name
        _emit(event_queue, "mesero", {
            "msg": f"Mesero {mid} listo",
            "mesero_id": mid, "estado": "listo", "hilo": hilo,
        })
        while not stop_event.is_set():
            try:
                pedido = cola_comida.get(timeout=1)
            except queue.Empty:
                continue

            cid, plato = pedido["cliente_id"], pedido["plato"]
            _emit(event_queue, "mesero", {
                "msg": f"Mesero {mid} lleva '{plato}' a Cliente {cid:02d}",
                "mesero_id": mid, "cliente_id": cid, "plato": plato, "estado": "entregando",
            })

            t = random.uniform(1, 2) + cfg.get("extra_entrega", 0)
            time.sleep(t)

            _emit(event_queue, "mesero", {
                "msg": f"Mesero {mid}: '{plato}' entregado a Cliente {cid:02d} [{t:.1f}s]",
                "mesero_id": mid, "cliente_id": cid, "plato": plato,
                "estado": "entregado", "t_entrega": round(t, 1),
            })
            _emit(event_queue, "sem", {
                "msg": f"Mesero {mid} desbloquea Cliente {cid:02d}",
                "accion": "SET", "recurso": "evento_listo",
                "mesero_id": mid, "cliente_id": cid,
            })
            cola_notificaciones.put(cid)

        _emit(event_queue, "mesero", {
            "msg": f"Mesero {mid} cierra turno",
            "mesero_id": mid, "estado": "cerrado",
        })

    hilos = [
        threading.Thread(target=mesero, args=(i,), name=f"Mesero-{i}")
        for i in range(1, cfg["num_meseros"] + 1)
    ]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()

    _emit(event_queue, "system", {
        "msg": f"Proceso Servicio terminado [PID {pid}]",
        "proceso": "servicio", "pid": pid, "done": True,
    })


# ── Coordinator ───────────────────────────────────────────────────────────────

def run_simulation(config_dict: dict, event_queue):
    """
    Coordinator — runs in a background thread inside the FastAPI process.
    Forks three child processes (clientes, cocina, servicio) using the default
    'fork' start method on Linux, demonstrating real multiprocessing.
    """
    esc = ESCENARIOS.get(config_dict.get("escenario", 0), ESCENARIOS[0])
    cfg = {**config_dict, **esc}

    sem_mesas           = multiprocessing.Semaphore(cfg["num_mesas"])
    sem_espacio_cocina  = multiprocessing.Semaphore(CAP_COCINA)
    # One sub-queue per priority level; maxsize=1 keeps total effective capacity at 3.
    cola_pedidos        = ColaConPrioridad(maxsize=1)
    cola_comida         = multiprocessing.Queue()
    cola_notificaciones = multiprocessing.Queue()
    stop_event          = multiprocessing.Event()

    # ESC-5: two extra semaphores acquired in reverse order by odd/even cooks.
    sem_A = multiprocessing.Semaphore(1) if cfg.get("escenario") == 5 else None
    sem_B = multiprocessing.Semaphore(1) if cfg.get("escenario") == 5 else None

    _emit(event_queue, "system", {
        "msg": f"Simulación iniciada — escenario: {esc['nombre']} [coordinador PID {os.getpid()}]",
        "escenario": esc["nombre"],
    })

    p_cocina = multiprocessing.Process(
        target=proceso_cocina,
        args=(cfg, sem_espacio_cocina, cola_pedidos, cola_comida, event_queue, stop_event, sem_A, sem_B),
        name="ProcCocina", daemon=True,
    )
    p_servicio = multiprocessing.Process(
        target=proceso_servicio,
        args=(cfg, cola_comida, cola_notificaciones, event_queue, stop_event),
        name="ProcServicio", daemon=True,
    )
    p_clientes = multiprocessing.Process(
        target=proceso_clientes,
        args=(cfg, sem_mesas, cola_pedidos, cola_notificaciones, event_queue),
        name="ProcClientes", daemon=True,
    )

    p_cocina.start()
    p_servicio.start()
    p_clientes.start()

    _emit(event_queue, "system", {
        "msg": (
            f"Procesos forkeados — "
            f"Clientes PID {p_clientes.pid}, "
            f"Cocina PID {p_cocina.pid}, "
            f"Servicio PID {p_servicio.pid}"
        ),
        "pids": {
            "clientes": p_clientes.pid,
            "cocina": p_cocina.pid,
            "servicio": p_servicio.pid,
        },
    })

    p_clientes.join()
    stop_event.set()
    # ESC-5 deadlock resolution adds ~(1.5 + DEADLOCK_TIMEOUT) seconds per cook.
    cocina_timeout = 20 if cfg.get("escenario") == 5 else 10
    p_cocina.join(timeout=cocina_timeout)
    p_servicio.join(timeout=10)

    _emit(event_queue, "done", {"msg": "Simulación completada"})
