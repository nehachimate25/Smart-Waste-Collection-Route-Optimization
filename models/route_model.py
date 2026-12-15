"""
models/route_model.py

RouteStep and Route classes.

A Route is what gets built by services/route_service.py (in a later step)
by combining the Graph, Priority Queue, Queue, and Stack. It is also
exactly what gets pushed onto the Stack data structure one step at a
time, and what eventually gets saved into collection_history.

Kept deliberately simple: a Route is just an ordered list of RouteSteps
plus running totals. All the interesting DSA work happens in
route_service.py, not here - this file only defines the shape of the
data being carried around.
"""

import json


class RouteStep:
    """One stop in a route: either the depot or a bin."""

    def __init__(self, location_name, latitude, longitude,
                 stop_type, bin_id=None, distance_from_previous_km=0,
                 waste_collected_kg=0):
        self.location_name = location_name
        self.latitude = latitude
        self.longitude = longitude
        self.stop_type = stop_type  # "DEPOT" or "BIN"
        self.bin_id = bin_id  # None for depot stops
        self.distance_from_previous_km = distance_from_previous_km
        self.waste_collected_kg = waste_collected_kg

    def to_dict(self):
        return {
            "location_name": self.location_name,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "stop_type": self.stop_type,
            "bin_id": self.bin_id,
            "distance_from_previous_km": round(self.distance_from_previous_km, 3),
            "waste_collected_kg": self.waste_collected_kg,
        }

    def __repr__(self):
        return f"<RouteStep {self.stop_type} '{self.location_name}'>"


class Route:
    """
    An ordered sequence of RouteSteps for a single vehicle trip,
    starting and ending at the depot.
    """

    def __init__(self, vehicle_id):
        self.vehicle_id = vehicle_id
        self.steps = []  # list[RouteStep] - a List/Dynamic Array in action
        self.total_distance_km = 0.0
        self.total_waste_kg = 0.0

    def add_step(self, step: RouteStep):
        self.steps.append(step)
        self.total_distance_km += step.distance_from_previous_km
        self.total_waste_kg += step.waste_collected_kg

    def collected_bin_ids(self):
        """List of bin_ids actually collected on this route (excludes depot stops)."""
        return [s.bin_id for s in self.steps if s.stop_type == "BIN"]

    def to_dict(self):
        return {
            "vehicle_id": self.vehicle_id,
            "steps": [s.to_dict() for s in self.steps],
            "total_distance_km": round(self.total_distance_km, 3),
            "total_waste_kg": self.total_waste_kg,
            "collected_bins": self.collected_bin_ids(),
        }

    def to_history_row(self, optimization_result=""):
        """
        Shape this Route into the exact columns collection_history expects,
        ready to be inserted with database/db.py's execute().
        """
        return {
            "vehicle_id": self.vehicle_id,
            "collected_bins": json.dumps(self.collected_bin_ids()),
            "total_waste": self.total_waste_kg,
            "total_distance": round(self.total_distance_km, 3),
            "route": json.dumps([s.to_dict() for s in self.steps]),
            "optimization_result": optimization_result,
        }

    def __repr__(self):
        return (f"<Route vehicle={self.vehicle_id} stops={len(self.steps)} "
                f"distance={round(self.total_distance_km, 2)}km "
                f"waste={self.total_waste_kg}kg>")
