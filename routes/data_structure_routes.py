"""
routes/data_structure_routes.py

REST API backing the Data Structures page. The page is an EDUCATIONAL demonstration: it never
reads the database, so it costs the same whether the application holds 10, 1,000 or 10,000 bins.

    GET  /api/data-structures/examples
         Small FIXED worked examples (6 locations, 5 sample bins). Every value is produced by
         genuinely running the project's own classes - Graph, MinHeap, PriorityQueue, Queue,
         Stack, HashTable, Bin, Vehicle - on the constant sample data below.

    POST /api/data-structures/examples/shortest-path     {"start": "...", "destination": "..."}
         Runs the project's real Dijkstra implementation on the fixed sample graph.

Neither endpoint touches SQLite, bin_service, vehicle_service or route_service. (The former
GET /api/data-structures/live, which rebuilt every structure from the current database, was
removed on purpose: its cost grew with the number of stored bins.)
"""

from functools import lru_cache

from flask import Blueprint, request

from algorithms.dijkstra import dijkstra, reconstruct_path
from data_structures.graph import Graph
from data_structures.hash_table import HashTable
from data_structures.priority_queue import PriorityQueue
from data_structures.queue import Queue
from data_structures.stack import Stack
from models.bin_model import Bin
from models.vehicle_model import Vehicle, VehicleCapacityError
from utils.api_helpers import success, error
from utils.priority_config import get_priority, get_priority_weight

ds_bp = Blueprint("data_structures_api", __name__, url_prefix="/api/data-structures")

# ----------------------------------------------------------------------------------------
# FIXED SAMPLE DATA - the only input to this module. Nothing here comes from the database.
# ----------------------------------------------------------------------------------------
DEPOT = "Depot"
SAMPLE_BINS = [   # (bin_id, name, waste level %)
    ("BIN-A", "Bin A", 35),
    ("BIN-B", "Bin B", 95),
    ("BIN-C", "Bin C", 82),
    ("BIN-D", "Bin D", 67),
    ("BIN-E", "Bin E", 48),
]
BIN_NAME = {b[0]: b[1] for b in SAMPLE_BINS}
BIN_LEVEL = {b[0]: b[2] for b in SAMPLE_BINS}
ARRIVAL_ORDER = ["BIN-B", "BIN-C", "BIN-A", "BIN-D", "BIN-E"]   # order the collection requests arrived in
SAMPLE_EDGES = [  # undirected, distance in km
    (DEPOT, "BIN-A", 2.4), (DEPOT, "BIN-B", 3.1), (DEPOT, "BIN-C", 4.6),
    ("BIN-A", "BIN-B", 1.8), ("BIN-A", "BIN-D", 3.5), ("BIN-B", "BIN-C", 2.2),
    ("BIN-B", "BIN-E", 4.1), ("BIN-C", "BIN-E", 1.9), ("BIN-D", "BIN-E", 2.7),
]


def _step(operation, result):
    return {"operation": operation, "result": result}


def _sample_graph():
    g = Graph()
    for vertex in [DEPOT] + [b[0] for b in SAMPLE_BINS]:
        g.add_vertex(vertex)
    for a, b, km in SAMPLE_EDGES:
        g.add_edge(a, b, km)
    return g


# ------------------------------------------------------------------ individual examples ----

def _graph_example():
    g = _sample_graph()
    display = g.to_display_dict()
    return {
        "vertex_count": g.vertex_count(), "edge_count": g.edge_count(), "is_connected": g.is_connected(),
        "adjacency_list": {v: [{"neighbor": n, "distance_km": w} for n, w in nb] for v, nb in display.items()},
        "steps": [
            _step(f"get_neighbors('{DEPOT}')", [f"{n} ({w} km)" for n, w in display[DEPOT]]),
            _step(f"get_weight('{DEPOT}', 'BIN-A')", f"{g.get_weight(DEPOT, 'BIN-A')} km"),
            _step(f"bfs('{DEPOT}')", g.bfs(DEPOT)),
            _step("is_connected()", g.is_connected()),
        ],
    }


def _priority_queue_example():
    pq = PriorityQueue()
    pushes = []
    for bin_id in ARRIVAL_ORDER:
        weight = get_priority_weight(BIN_LEVEL[bin_id])
        pq.push(bin_id, weight)
        pushes.append(_step(f"push('{bin_id}', {weight})",
                            f"{BIN_NAME[bin_id]} at {BIN_LEVEL[bin_id]}% is {get_priority(BIN_LEVEL[bin_id])}; peek() is now {pq.peek()[0]}"))
    # the heap's internal array, read once for display (index i has children 2i+1 and 2i+2)
    heap_array = [{"bin_id": item, "weight": priority} for priority, _order, item in pq._heap._heap]
    peeked = pq.peek()
    pops = []
    while not pq.is_empty():
        item, weight = pq.pop()
        pops.append({"bin_id": item, "weight": weight, "priority": get_priority(BIN_LEVEL[item]), "level": BIN_LEVEL[item]})
    return {
        "weights": {"CRITICAL": 1, "HIGH": 2, "MEDIUM": 3, "LOW": 4},
        "pushes": pushes, "heap_array": heap_array, "peek": {"bin_id": peeked[0], "weight": peeked[1]},
        "pop_order": pops,
    }


def _queue_example():
    q = Queue()
    steps = []
    for bin_id in ARRIVAL_ORDER:
        q.enqueue(bin_id)
        steps.append(_step(f"enqueue('{bin_id}')", q.to_list()))
    steps.append(_step("front()", q.front()))
    leaving = q.dequeue()
    steps.append(_step("dequeue()", f"{leaving} leaves first -> {q.to_list()}"))
    return {"arrival_order": ARRIVAL_ORDER, "steps": steps}


def _stack_example():
    s = Stack()
    steps = []
    for stop in [DEPOT, "BIN-B", "BIN-C", "BIN-A"]:
        s.push(stop)
        steps.append(_step(f"push('{stop}')", s.to_list(most_recent_first=True)))
    steps.append(_step("peek()", s.peek()))
    undone = s.pop()
    steps.append(_step("pop()", f"{undone} is undone first -> {s.to_list(most_recent_first=True)}"))
    return {"steps": steps}


def _hash_table_example():
    ht = HashTable(num_buckets=4)   # deliberately tiny: 5 keys in 4 buckets guarantees a visible collision
    for bin_id, name, level in SAMPLE_BINS:
        ht.put(bin_id, f"{name} ({get_priority(level)})")
    rows = ht.to_display_rows()
    steps = [
        _step("get_hash('BIN-B')", ht.get_hash("BIN-B")),
        _step("get('BIN-B')", ht.get("BIN-B")),
        _step("delete('BIN-D')", ht.delete("BIN-D")),
        _step("get('BIN-D')", ht.get("BIN-D")),
    ]
    return {"bucket_count": ht.num_buckets, "rows": rows, "has_collision": any(r["collision"] for r in rows),
            "steps": steps}


def _list_example():
    items = []
    steps = []
    for bin_id in ["BIN-A", "BIN-B", "BIN-C"]:
        items.append(bin_id)
        steps.append(_step(f"append('{bin_id}')", list(items)))
    steps.append(_step("items[1]", items[1]))
    items.insert(1, "BIN-X")
    steps.append(_step("insert(1, 'BIN-X')", list(items)))
    removed = items.pop()
    steps.append(_step("pop()", f"removed {removed} -> {list(items)}"))
    steps.append(_step("len(items)", len(items)))
    return {"steps": steps}


def _classes_example():
    b = Bin(bin_id="BIN-B", name="Bin B", latitude=18.52, longitude=73.85, waste_level=60,
            current_waste_kg=60, maximum_capacity_kg=100)
    steps = [_step("Bin(waste_level=60)", f"priority = {b.priority}")]
    b.update_waste_level(95)
    steps.append(_step("update_waste_level(95)", f"priority recomputed -> {b.priority}"))
    b.update_waste_level(30)
    b.apply_priority_boost("HIGH", "Overflowing after an event")
    steps.append(_step("update_waste_level(30) + apply_priority_boost('HIGH')",
                       f"automatic = {b.automatic_priority}, effective = {b.priority}"))

    v = Vehicle(vehicle_id="VEH-S", vehicle_number="SAMPLE-01", driver_name="Sample", maximum_capacity_kg=100)
    steps.append(_step("Vehicle(maximum_capacity_kg=100).can_collect(60)", v.can_collect(60)))
    v.load_waste(60)
    steps.append(_step("load_waste(60)", f"remaining capacity = {v.remaining_capacity()} kg"))
    try:
        v.load_waste(60)
    except VehicleCapacityError as e:
        steps.append(_step("load_waste(60) again", f"VehicleCapacityError: {e}"))
    return {"steps": steps}


def _dijkstra_example():
    g = _sample_graph()
    return {"vertices": g.get_vertices(), "default_start": DEPOT, "default_destination": "BIN-E",
            "edges": [{"from": a, "to": b, "distance_km": km} for a, b, km in SAMPLE_EDGES]}


@lru_cache(maxsize=1)
def _examples_payload():
    """The sample data never changes, so the payload is built once per process."""
    return {
        "sample_bins": [{"bin_id": i, "name": n, "waste_level": l, "priority": get_priority(l)} for i, n, l in SAMPLE_BINS],
        "graph": _graph_example(),
        "priority_queue": _priority_queue_example(),
        "queue": _queue_example(),
        "stack": _stack_example(),
        "hash_table": _hash_table_example(),
        "list_array": _list_example(),
        "classes": _classes_example(),
        "dijkstra": _dijkstra_example(),
    }


@ds_bp.route("/examples", methods=["GET"])
def examples():
    return success(_examples_payload())


@ds_bp.route("/examples/shortest-path", methods=["POST"])
def example_shortest_path():
    body = request.get_json(silent=True) or {}
    start, destination = body.get("start"), body.get("destination")
    if not start or not destination:
        return error("Both 'start' and 'destination' are required.")
    graph = _sample_graph()
    for label, v in (("start", start), ("destination", destination)):
        if not graph.has_vertex(v):
            return error(f"Unknown {label} vertex '{v}' - choose one of the sample locations.", status=404)

    result = dijkstra(graph, start)
    distance = result["distances"].get(destination)
    reachable = distance is not None and distance != float("inf")
    return success({
        "start": start, "destination": destination, "reachable": reachable,
        "distance": round(distance, 2) if reachable else None,
        "path": reconstruct_path(result["previous"], start, destination) if reachable else [],
        "visited_nodes": result["visited_order"],
        "distances": {v: (round(d, 2) if d != float("inf") else None) for v, d in result["distances"].items()},
    })
