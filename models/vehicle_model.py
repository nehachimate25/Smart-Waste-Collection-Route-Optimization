"""
models/vehicle_model.py

The Vehicle class - represents a waste collection vehicle.

This class enforces the capacity rule from the project spec directly
in its methods (not just in the UI), so a vehicle can NEVER be loaded
beyond its maximum_capacity_kg no matter which part of the app calls it.
"""


class VehicleCapacityError(Exception):
    """Raised when an operation would overload a vehicle beyond capacity."""
    pass


class Vehicle:
    VALID_STATUSES = {"AVAILABLE", "ON ROUTE", "FULL", "MAINTENANCE"}

    def __init__(self, vehicle_id, vehicle_number, driver_name,
                 maximum_capacity_kg, current_load_kg=0,
                 status="AVAILABLE", is_demo=False, id=None, created_at=None,
                 vehicle_type=None):
        self.id = id
        self.vehicle_id = vehicle_id  # e.g. "VEH001"
        self.vehicle_number = vehicle_number
        self.driver_name = driver_name

        if maximum_capacity_kg <= 0:
            raise ValueError("maximum_capacity_kg must be greater than 0")
        self.maximum_capacity_kg = maximum_capacity_kg

        if current_load_kg < 0 or current_load_kg > maximum_capacity_kg:
            raise ValueError("current_load_kg must be between 0 and maximum_capacity_kg")
        self.current_load_kg = current_load_kg

        self.status = status if status in self.VALID_STATUSES else "AVAILABLE"
        self.is_demo = is_demo
        self.created_at = created_at
        self.vehicle_type = vehicle_type

    def remaining_capacity(self):
        """How much more weight (kg) this vehicle can still carry."""
        return self.maximum_capacity_kg - self.current_load_kg

    def can_collect(self, waste_kg):
        """Check WITHOUT modifying state - used by route_service to decide
        whether a bin can be added to the current route leg."""
        return waste_kg <= self.remaining_capacity()

    def load_waste(self, waste_kg):
        """
        Add waste to the vehicle's current load.
        Raises VehicleCapacityError instead of silently overloading -
        this is the enforcement point mentioned in Section 19 of the spec.
        """
        if not self.can_collect(waste_kg):
            raise VehicleCapacityError(
                f"Vehicle {self.vehicle_id} cannot collect {waste_kg}kg - "
                f"only {self.remaining_capacity()}kg remaining "
                f"(capacity {self.maximum_capacity_kg}kg)."
            )
        self.current_load_kg += waste_kg
        if self.current_load_kg >= self.maximum_capacity_kg:
            self.status = "FULL"

    def unload_at_depot(self):
        """Vehicle returns to depot and empties its load (Section 19 workflow)."""
        self.current_load_kg = 0
        self.status = "AVAILABLE"

    def to_dict(self):
        return {
            "id": self.id,
            "vehicle_id": self.vehicle_id,
            "vehicle_number": self.vehicle_number,
            "driver_name": self.driver_name,
            "maximum_capacity_kg": self.maximum_capacity_kg,
            "current_load_kg": self.current_load_kg,
            "remaining_capacity_kg": self.remaining_capacity(),
            "available_capacity_kg": self.remaining_capacity(),
            "vehicle_type": self.vehicle_type,
            "status": self.status,
            "is_demo": self.is_demo,
            "created_at": self.created_at,
        }

    @staticmethod
    def from_row(row):
        return Vehicle(
            id=row["id"],
            vehicle_id=row["vehicle_id"],
            vehicle_number=row["vehicle_number"],
            driver_name=row["driver_name"],
            maximum_capacity_kg=row["maximum_capacity_kg"],
            current_load_kg=row["current_load_kg"],
            status=row["status"],
            is_demo=bool(row["is_demo"]),
            created_at=row["created_at"],
            vehicle_type=row["vehicle_type"] if "vehicle_type" in row.keys() else None,
        )

    def __repr__(self):
        return (f"<Vehicle {self.vehicle_id} load={self.current_load_kg}/"
                f"{self.maximum_capacity_kg}kg status={self.status}>")
