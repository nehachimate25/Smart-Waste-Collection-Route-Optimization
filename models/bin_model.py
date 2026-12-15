"""
models/bin_model.py

The Bin class - represents a single waste bin.

WHY A CLASS (not just a dict)?
This is a direct requirement of the project spec: "Classes and Objects"
is itself one of the Data Structures we must demonstrate. A Bin object
is what gets:
  - stored as a vertex's data in the Graph (data_structures/graph.py)
  - stored as the value in the Hash Table (data_structures/hash_table.py)
  - pushed into the Priority Queue (data_structures/priority_queue.py)

PRIORITY vs AUTOMATIC PRIORITY vs REQUESTED PRIORITY:
    self.automatic_priority - ALWAYS derived purely from waste_level.
        Never touched by a boost request. This is what the system would
        say with no human intervention.
    self.requested_priority - set only if the user requests a boost
        (e.g. "CRITICAL" because of overflow risk near a public area).
    self.priority - the EFFECTIVE priority actually used everywhere
        else in the codebase (Graph, Priority Queue, route_service) -
        whichever of automatic_priority and requested_priority is MORE
        URGENT. A boost can only ever make a bin's effective priority
        more urgent, never less - so a boost request can't be used to
        artificially suppress a bin that's already genuinely critical,
        and an expired/redundant boost harmlessly falls back to
        whatever the real waste level already justifies.
"""

from utils.priority_config import get_priority, PRIORITY_WEIGHT

VALID_PRIORITIES = set(PRIORITY_WEIGHT.keys())


class Bin:
    def __init__(self, bin_id, name, latitude, longitude,
                 waste_level=0, current_waste_kg=0, maximum_capacity_kg=100,
                 status="ACTIVE", is_demo=False, id=None, created_at=None,
                 user_id=None, image_filename=None, priority_boost=False,
                 requested_priority=None, boost_reason=None,
                 waste_category=None, notes=None, updated_at=None):
        self.id = id  # database primary key (None until saved)
        self.bin_id = bin_id  # human-readable id, e.g. "BIN001"
        self.name = name
        self.latitude = latitude
        self.longitude = longitude
        self.waste_level = waste_level  # percentage 0-100
        self.current_waste_kg = current_waste_kg
        self.maximum_capacity_kg = maximum_capacity_kg
        self.status = status  # ACTIVE / COLLECTED / INACTIVE
        self.is_demo = is_demo
        self.created_at = created_at
        self.updated_at = updated_at  # last state change (NULL for rows that pre-date the column)

        self.user_id = user_id                    # which registered user reported this bin (nullable)
        self.image_filename = image_filename        # filename under uploads/bins/, not a base64 blob
        self.priority_boost = priority_boost         # True if a boost is currently active
        self.requested_priority = requested_priority
        self.boost_reason = boost_reason
        self.waste_category = waste_category
        self.notes = notes

        self.automatic_priority = get_priority(self.waste_level)
        self.priority = self._effective_priority()

    def _effective_priority(self):
        """The MORE URGENT of automatic_priority and (requested_priority if boosted)."""
        if self.priority_boost and self.requested_priority:
            return min(
                [self.automatic_priority, self.requested_priority],
                key=lambda p: PRIORITY_WEIGHT[p],
            )
        return self.automatic_priority

    def update_waste_level(self, new_waste_level):
        """
        Update the waste level and automatically recompute BOTH
        automatic_priority and the effective priority. This is the
        ONLY way priority should ever change from waste level - it
        guarantees they can never drift out of sync.
        """
        self.waste_level = new_waste_level
        self.automatic_priority = get_priority(new_waste_level)
        self.priority = self._effective_priority()

    def apply_priority_boost(self, requested_priority, reason):
        """
        Record a user's priority-boost request. Only takes effect if it
        actually makes the bin MORE urgent than its automatic priority -
        requesting a boost to something less urgent than the current
        automatic priority is accepted but has no practical effect,
        exactly like requesting a boost to the same level.
        """
        if requested_priority not in VALID_PRIORITIES:
            raise ValueError(f"'{requested_priority}' is not a valid priority.")
        self.priority_boost = True
        self.requested_priority = requested_priority
        self.boost_reason = reason
        self.priority = self._effective_priority()

    def clear_priority_boost(self):
        self.priority_boost = False
        self.requested_priority = None
        self.boost_reason = None
        self.priority = self._effective_priority()

    def mark_collected(self):
        """Called once a collector actually collects this bin. Also clears
        any active boost, since a freshly-emptied bin starts over clean."""
        self.current_waste_kg = 0
        self.update_waste_level(0)
        self.clear_priority_boost()
        self.status = "COLLECTED"

    def to_dict(self):
        """Convert to a plain dict - used for JSON API responses."""
        return {
            "id": self.id,
            "bin_id": self.bin_id,
            "name": self.name,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "waste_level": self.waste_level,
            "current_waste_kg": self.current_waste_kg,
            "maximum_capacity_kg": self.maximum_capacity_kg,
            "priority": self.priority,
            "automatic_priority": self.automatic_priority,
            "priority_boost": self.priority_boost,
            "requested_priority": self.requested_priority,
            "boost_reason": self.boost_reason,
            "status": self.status,
            "is_demo": self.is_demo,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "user_id": self.user_id,
            "image_filename": self.image_filename,
            "waste_category": self.waste_category,
            "notes": self.notes,
        }

    @staticmethod
    def from_row(row):
        """
        Build a Bin object from a sqlite3.Row (as returned by database/db.py).
        Centralizing this conversion means the rest of the app never has
        to manually map row["column"] -> Bin attribute more than once.
        """
        keys = row.keys()
        return Bin(
            id=row["id"],
            bin_id=row["bin_id"],
            name=row["name"],
            latitude=row["latitude"],
            longitude=row["longitude"],
            waste_level=row["waste_level"],
            current_waste_kg=row["current_waste_kg"],
            maximum_capacity_kg=row["maximum_capacity_kg"],
            status=row["status"],
            is_demo=bool(row["is_demo"]),
            created_at=row["created_at"],
            updated_at=row["updated_at"] if "updated_at" in keys else None,
            user_id=row["user_id"] if "user_id" in keys else None,
            image_filename=row["image_filename"] if "image_filename" in keys else None,
            priority_boost=bool(row["priority_boost"]) if "priority_boost" in keys and row["priority_boost"] is not None else False,
            requested_priority=row["requested_priority"] if "requested_priority" in keys else None,
            boost_reason=row["boost_reason"] if "boost_reason" in keys else None,
            waste_category=row["waste_category"] if "waste_category" in keys else None,
            notes=row["notes"] if "notes" in keys else None,
        )

    def __repr__(self):
        boost_tag = " [BOOSTED]" if self.priority_boost else ""
        return f"<Bin {self.bin_id} '{self.name}' {self.waste_level}% ({self.priority}){boost_tag}>"
