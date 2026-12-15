"""
routes/history_routes.py

    GET /api/history
    GET /api/history/<route_code>/map

Every route (all versions) with its trips, per-bin collection details and
depot unload events - the single source for the History page's table,
expandable trip details and compact charts. Road geometry is NOT included
here (fetch GET /api/routes/<code> for the map).

The map endpoint returns a route's permanent map snapshot: depot, bins and the OSRM road
geometry exactly as they were stored when the route was saved (routes.depot_*, route_steps.*).
It never reads the live `bins` table, so later bin edits/deletions, new bins or newer route
versions can never change an old route's map.

Rows archived by the ORIGINAL one-shot pipeline (collection_history rows
with no route_code) are appended as simple "legacy" entries so old data is
never hidden.
"""

import json
from flask import Blueprint
from database.db import query_all
from services import route_service
from utils.api_helpers import success, error

history_bp = Blueprint("history_api", __name__, url_prefix="/api/history")


@history_bp.route("", methods=["GET"])
def list_history():
    routes = route_service.get_all_routes(include_geometry=False)
    legacy = []
    for row in query_all("SELECT * FROM collection_history WHERE route_code IS NULL ORDER BY date DESC"):
        legacy.append({
            "id": row["id"], "date": row["date"], "vehicle_id": row["vehicle_id"],
            "collected_bins": json.loads(row["collected_bins"]), "total_waste": row["total_waste"],
            "total_distance": row["total_distance"], "route": json.loads(row["route"]) if row["route"] else [],
            "optimization_result": row["optimization_result"],
        })
    return success({"routes": routes, "legacy": legacy})


@history_bp.route("/<route_code>/map", methods=["GET"])
def route_map_snapshot(route_code):
    route = route_service.get_route_details(route_code, include_geometry=True)
    if route is None:
        return error(f"Route '{route_code}' not found.", status=404)

    trips, segments_total, segments_missing = [], 0, 0
    for t in route["trips"]:
        steps = []
        for s in t["steps"]:
            if s["step_type"] != "DEPOT_START":
                segments_total += 1
                if not s.get("segment_geometry") or len(s["segment_geometry"]) < 2:
                    segments_missing += 1
            steps.append({
                "step_type": s["step_type"], "sequence_number": s["sequence_number"],
                "location_name": s["location_name"], "latitude": s["latitude"], "longitude": s["longitude"],
                "priority": s["priority"], "segment_distance_km": s["segment_distance_km"],
                "segment_time_min": s["segment_time_min"], "segment_geometry": s.get("segment_geometry"),
            })
        trips.append({"trip_number": t["trip_number"], "steps": steps})

    return success({
        "route_code": route["route_code"], "status": route["status"], "created_at": route["created_at"],
        "depot": {"name": route["depot_name"], "latitude": route["depot_latitude"], "longitude": route["depot_longitude"]},
        "trips": trips,
        # legacy routes saved before geometry was stored simply have no polyline; nothing is ever faked
        "geometry_complete": segments_missing == 0 and segments_total > 0,
        "segments_missing_geometry": segments_missing,
    })
