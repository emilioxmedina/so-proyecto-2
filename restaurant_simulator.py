# Simulador de Restaurante Concurrente — Sistemas Operativos Parte 1

import threading
import time
import random
import queue
from datetime import datetime

NUM_CLIENTES   = 7
NUM_COCINEROS  = 3
NUM_MESEROS    = 2
CAP_COCINA     = 5

TIEMPO_COCINAR = (2, 4)
TIEMPO_ENTREGA = (1, 2)
TIEMPO_LLEGADA = (0.3, 1.0)
TIEMPO_COMER   = (2, 3)

PLATOS = ["Pasta Carbonara", "Pollo a la Plancha", "Sopa de Tomate",
          "Filete de Res",   "Ensalada César",     "Pizza Margarita",
          "Tacos de Carne",  "Salmón al Horno",    "Risotto", "Hamburguesa"]

ESCENARIOS = [
    # nombre                      cook  srv  llegada comer  mesa  cola  plato mesas
    ("Normal",                      0,   0,   0.7,    0,    None,  10,   60,   5),
    ("ESC-1: Cocina lenta",        30,   0,   0.2,    0,    None,   0,   15,   5),
    ("ESC-2: Meseros lentos",       0,  15,   0.7,    0,    None,  10,   20,   5),
    ("ESC-3: Clientes en ráfaga",   0,   0,   0.0,    0,       3,  10,   60,   2),
    ("ESC-4: Clientes comen lento", 0,   0,   0.3,   25,       3,  10,   60,   2),
]

def elegir_escenario():
    Cx = {
        "reset":   "\033[0m", "bold":    "\033[1m",
        "sistema": "\033[95m","dim":     "\033[2m",
        "error":   "\033[91m",
    }
    B, R, SIS, DIM, ERR = Cx["bold"], Cx["reset"], Cx["sistema"], Cx["dim"], Cx["error"]
    SEP = "═" * 72

    print(f"\n{B}{SIS}{SEP}{R}")
    print(f"{B}  SIMULADOR DE RESTAURANTE CONCURRENTE{R}")
    print(f"{B}{SIS}{SEP}{R}\n")
    print(f"  Selecciona un escenario:\n")
    print(f"  {DIM}0{R}  —  Normal")
    print(f"  {DIM}1{R}  —  ESC-1: Cocina lenta          → cola_pedidos se llena → {ERR}clientes rechazados{R}")
    print(f"  {DIM}2{R}  —  ESC-2: Meseros lentos         → timeout de plato      → {ERR}clientes rechazados{R}")
    print(f"  {DIM}3{R}  —  ESC-3: Clientes en ráfaga     → sem_mesas agotado     → {ERR}clientes rechazados{R}")
    print(f"  {DIM}4{R}  —  ESC-4: Clientes comen lento   → mesas bloqueadas      → {ERR}clientes rechazados{R}")
    print()

    while True:
        try:
            opcion = int(input("  Opción [0-4]: "))
            if 0 <= opcion <= 4:
                return ESCENARIOS[opcion]
        except ValueError:
            pass
        print("  Ingresa un número entre 0 y 4.")

(nombre_esc, EXTRA_COCINAR, EXTRA_ENTREGA,
 PAUSA_LLEGADA, EXTRA_COMER,
 TIMEOUT_MESA, TIMEOUT_COLA, TIMEOUT_PLATO, NUM_MESAS) = elegir_escenario()

sem_mesas          = threading.Semaphore(NUM_MESAS)
sem_espacio_cocina = threading.Semaphore(CAP_COCINA)
cola_pedidos       = queue.Queue(maxsize=3)   # capacidad reducida para que ESC-1 la sature
cola_comida        = queue.Queue()
mutex_log          = threading.Lock()
mutex_stats        = threading.Lock()

stats = {"clientes_atendidos": 0, "pedidos_completados": 0,
         "tiempo_total_espera": 0.0, "rechazados": 0}

C = {
    "reset":    "\033[0m",   "bold":     "\033[1m",    "dim":    "\033[2m",
    "cliente":  "\033[94m",  "cocinero": "\033[93m",   "mesero": "\033[92m",
    "sistema":  "\033[95m",  "error":    "\033[91m",
    "sem":      "\033[38;5;208m",
}

def log(tipo, msg):
    ts = datetime.now().strftime("%H:%M:%S.%f")[:-3]
    with mutex_log:
        print(f"  [{ts}]  {C.get(tipo, C['reset'])}{msg}{C['reset']}")

def log_sem(tipo, accion, recurso, detalle=""):
    ts = datetime.now().strftime("%H:%M:%S.%f")[:-3]
    tag = f"{C['sem']}[SEM {accion}]{C['reset']}"
    with mutex_log:
        print(f"  [{ts}]  {tag} {C.get(tipo, C['reset'])}{recurso}{C['reset']}  {detalle}")

def log_rechazo(msg):
    ts = datetime.now().strftime("%H:%M:%S.%f")[:-3]
    with mutex_log:
        print(f"  [{ts}]  {C['error']}{msg}{C['reset']}")


# ── PROCESO Clientes — cada cliente es un hilo ────────────────────────────────
def cliente(cliente_id):
    hilo  = threading.current_thread().name
    plato = random.choice(PLATOS)
    t_llegada = time.time()

    log("cliente", f"[PROCESO: Clientes | HILO: {hilo}]  🚶 Cliente {cliente_id:02d} llega")

    log_sem("cliente", "ACQUIRE", "sem_mesas",
            f"Cliente {cliente_id:02d} espera mesa  (libres ≈{sem_mesas._value})")

    obtuvo_mesa = sem_mesas.acquire(timeout=TIMEOUT_MESA) if TIMEOUT_MESA else (sem_mesas.acquire() or True)

    if not obtuvo_mesa:
        log_rechazo(f"❌ RECHAZO — Cliente {cliente_id:02d}: sin mesa disponible tras {TIMEOUT_MESA}s, se va  [deadlock evitado: nunca tomó recursos]")
        with mutex_stats:
            stats["rechazados"] += 1
        return

    t_espera = time.time() - t_llegada
    log_sem("cliente", "OK    ", "sem_mesas",
            f"Cliente {cliente_id:02d} obtuvo mesa  [espera: {t_espera:.2f}s]")
    log("cliente", f"[PROCESO: Clientes | HILO: {hilo}]  ✅ Cliente {cliente_id:02d} se sienta  →  pide: {plato}")

    with mutex_stats:
        stats["tiempo_total_espera"] += t_espera

    pedido = {"cliente_id": cliente_id, "plato": plato, "t_pedido": time.time()}
    try:
        log_sem("cliente", "PUT   ", "cola_pedidos",
                f"Cliente {cliente_id:02d} envía '{plato}'  (cola: {cola_pedidos.qsize()}/{cola_pedidos.maxsize})")
        if TIMEOUT_COLA == 0:
            cola_pedidos.put_nowait(pedido)
        else:
            cola_pedidos.put(pedido, timeout=TIMEOUT_COLA)
    except queue.Full:
        log_rechazo(f"❌ RECHAZO — Cliente {cliente_id:02d}: cola_pedidos llena ({cola_pedidos.maxsize} pedidos), se va  [deadlock evitado: libera mesa]")
        sem_mesas.release()
        with mutex_stats:
            stats["rechazados"] += 1
        return

    evento_listo = threading.Event()
    pedido["evento"] = evento_listo
    log_sem("cliente", "WAIT  ", "evento_listo",
            f"Cliente {cliente_id:02d} bloqueado hasta recibir plato  (timeout: {TIMEOUT_PLATO}s)")
    evento_listo.wait(timeout=TIMEOUT_PLATO)

    if not evento_listo.is_set():
        log_rechazo(f"❌ RECHAZO — Cliente {cliente_id:02d}: plato no llegó en {TIMEOUT_PLATO}s, se va  [deadlock evitado: libera mesa]")
        sem_mesas.release()
        with mutex_stats:
            stats["rechazados"] += 1
        return

    t_comer = random.uniform(*TIEMPO_COMER) + EXTRA_COMER
    log("cliente", f"[PROCESO: Clientes | HILO: {hilo}]  😋 Cliente {cliente_id:02d} comiendo '{plato}' ({t_comer:.1f}s)")
    time.sleep(t_comer)

    sem_mesas.release()
    log_sem("cliente", "RELEASE", "sem_mesas",
            f"Cliente {cliente_id:02d} libera mesa  (libres ≈{sem_mesas._value})")
    log("cliente", f"[PROCESO: Clientes | HILO: {hilo}]  👋 Cliente {cliente_id:02d} se va")

    with mutex_stats:
        stats["clientes_atendidos"] += 1


# ── PROCESO Cocina — cada cocinero es un hilo ─────────────────────────────────
def cocinero(cocinero_id, stop_event):
    hilo = threading.current_thread().name
    log("cocinero", f"[PROCESO: Cocina | HILO: {hilo}]  👨‍🍳 Cocinero {cocinero_id} listo")

    while not stop_event.is_set():
        try:
            log_sem("cocinero", "GET   ", "cola_pedidos",
                    f"Cocinero {cocinero_id} espera pedido...")
            pedido = cola_pedidos.get(timeout=1)
        except queue.Empty:
            continue

        cid, plato = pedido["cliente_id"], pedido["plato"]
        log_sem("cocinero", "OK    ", "cola_pedidos",
                f"Cocinero {cocinero_id} tomó pedido de Cliente {cid:02d}")

        log_sem("cocinero", "ACQUIRE", "sem_espacio_cocina",
                f"Cocinero {cocinero_id} toma slot  (libres ≈{sem_espacio_cocina._value})")
        sem_espacio_cocina.acquire()

        log("cocinero", f"[PROCESO: Cocina | HILO: {hilo}]  🍳 Cocinero {cocinero_id} cocina '{plato}' para Cliente {cid:02d}")
        t = random.uniform(*TIEMPO_COCINAR) + EXTRA_COCINAR
        time.sleep(t)

        sem_espacio_cocina.release()
        log_sem("cocinero", "RELEASE", "sem_espacio_cocina",
                f"Cocinero {cocinero_id} libera slot  (libres ≈{sem_espacio_cocina._value})")
        log("cocinero", f"[PROCESO: Cocina | HILO: {hilo}]  ✔️  Cocinero {cocinero_id}: '{plato}' LISTO [{t:.1f}s]")

        pedido["t_listo"] = time.time()
        log_sem("cocinero", "PUT   ", "cola_comida", f"'{plato}' → meseros")
        cola_comida.put(pedido)
        cola_pedidos.task_done()

        with mutex_stats:
            stats["pedidos_completados"] += 1

    log("cocinero", f"[PROCESO: Cocina | HILO: {hilo}]  🚪 Cocinero {cocinero_id} cierra turno")


# ── PROCESO Servicio — cada mesero es un hilo ─────────────────────────────────
def mesero(mesero_id, stop_event):
    hilo = threading.current_thread().name
    log("mesero", f"[PROCESO: Servicio | HILO: {hilo}]  🛎️  Mesero {mesero_id} listo")

    while not stop_event.is_set():
        try:
            log_sem("mesero", "GET   ", "cola_comida",
                    f"Mesero {mesero_id} espera plato...")
            pedido = cola_comida.get(timeout=1)
        except queue.Empty:
            continue

        cid, plato = pedido["cliente_id"], pedido["plato"]
        log_sem("mesero", "OK    ", "cola_comida",
                f"Mesero {mesero_id} tomó '{plato}' para Cliente {cid:02d}")

        log("mesero", f"[PROCESO: Servicio | HILO: {hilo}]  🍽️  Mesero {mesero_id} lleva '{plato}' al Cliente {cid:02d}")
        t = random.uniform(*TIEMPO_ENTREGA) + EXTRA_ENTREGA
        time.sleep(t)
        log("mesero", f"[PROCESO: Servicio | HILO: {hilo}]  🎉 Mesero {mesero_id}: '{plato}' entregado a Cliente {cid:02d} [{t:.1f}s]")

        if "evento" in pedido:
            log_sem("mesero", "SET   ", "evento_listo",
                    f"Mesero {mesero_id} desbloquea a Cliente {cid:02d}")
            pedido["evento"].set()

        cola_comida.task_done()

    log("mesero", f"[PROCESO: Servicio | HILO: {hilo}]  🚪 Mesero {mesero_id} cierra turno")


# ── Main ───────────────────────────────────────────────────────────────────────
def main():
    SEP  = "═" * 72
    SEP2 = "─" * 72
    B, R = C["bold"], C["reset"]
    SIS, CLI, COC, MES, SEM, DIM = (C["sistema"], C["cliente"], C["cocinero"],
                                     C["mesero"],  C["sem"],     C["dim"])

    print(f"\n{B}{SIS}{SEP}{R}")
    print(f"  SIMULADOR DE RESTAURANTE CONCURRENTE  —  Sistemas Operativos Parte 1")
    print(f"{B}{SIS}{SEP}{R}\n")

    print(f"{B}  PROCESOS  {R}{DIM}(áreas lógicas del sistema){R}")
    print(f"  {SEP2}")
    print(f"  {CLI}● PROCESO Clientes{R}   — llegada y ciclo de vida de cada cliente")
    print(f"  {COC}● PROCESO Cocina{R}     — preparación de pedidos")
    print(f"  {MES}● PROCESO Servicio{R}   — entrega de platos\n")

    print(f"{B}  HILOS  {R}{DIM}(threading.Thread — workers concurrentes){R}")
    print(f"  {SEP2}")
    print(f"  {CLI}● Cliente-N{R}    → 1 hilo por cliente  ({NUM_CLIENTES} en total)")
    print(f"  {COC}● Cocinero-N{R}   → {NUM_COCINEROS} hilos en Proceso Cocina")
    print(f"  {MES}● Mesero-N{R}     → {NUM_MESEROS} hilos en Proceso Servicio\n")

    print(f"{B}  SEMÁFOROS  {R}{DIM}(líneas naranja en el log){R}")
    print(f"  {SEP2}")
    print(f"  {SEM}sem_mesas{R}           → Semaphore({NUM_MESAS})   acquire/release por cliente")
    print(f"  {SEM}sem_espacio_cocina{R}  → Semaphore({CAP_COCINA})   acquire/release por cocinero")
    print(f"  {SEM}cola_pedidos{R}        → Queue(3)     PUT (cliente) / GET (cocinero)")
    print(f"  {SEM}cola_comida{R}         → Queue()      PUT (cocinero) / GET (mesero)")
    print(f"  {SEM}evento_listo{R}        → Event        WAIT (cliente) / SET (mesero)")
    print(f"  {SEM}mutex_log/stats{R}     → Lock()       exclusión mutua en escritura\n")

    print(f"{B}  LOG{R}: {CLI}[PROCESO|HILO]{R} acción normal  ·  {SEM}[SEM OP]{R} operación de semáforo  ·  {C['error']}❌ RECHAZO{R} deadlock evitado")

    color_esc = C["error"] if nombre_esc != "Normal" else C["dim"]
    print(f"\n{B}  ESCENARIO ACTIVO{R}: {color_esc}{nombre_esc}{R}")
    print(f"\n  {SEP}\n")

    stop_event = threading.Event()

    hilos_cocina = [threading.Thread(target=cocinero, args=(i, stop_event),
                    name=f"Cocinero-{i}", daemon=True) for i in range(1, NUM_COCINEROS + 1)]
    hilos_mesero = [threading.Thread(target=mesero,   args=(i, stop_event),
                    name=f"Mesero-{i}",   daemon=True) for i in range(1, NUM_MESEROS + 1)]

    for h in hilos_cocina + hilos_mesero:
        h.start()

    hilos_cliente = []
    for i in range(1, NUM_CLIENTES + 1):
        h = threading.Thread(target=cliente, args=(i,), name=f"Cliente-{i:02d}")
        h.start()
        hilos_cliente.append(h)
        time.sleep(PAUSA_LLEGADA)

    for h in hilos_cliente:
        h.join()

    stop_event.set()
    for h in hilos_cocina + hilos_mesero:
        h.join(timeout=3)

    rechazados = stats["rechazados"]
    print(f"\n{B}{SIS}{SEP}{R}")
    print(f"  REPORTE FINAL")
    print(f"{B}{SIS}{SEP}{R}\n")
    print(f"  Escenario            : {nombre_esc}")
    print(f"  Clientes atendidos   : {stats['clientes_atendidos']}")
    print(f"  Pedidos completados  : {stats['pedidos_completados']}")
    color_rec = C["error"] if rechazados > 0 else C["dim"]
    print(f"  Clientes rechazados  : {color_rec}{rechazados}{R}")
    if stats["clientes_atendidos"] > 0:
        prom = stats["tiempo_total_espera"] / stats["clientes_atendidos"]
        print(f"  Tiempo promedio espera mesa: {prom:.2f}s")
    print(f"\n{B}  Simulación finalizada.{R}\n")


if __name__ == "__main__":
    main()