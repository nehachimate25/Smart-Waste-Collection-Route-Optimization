# Smart-Waste-Collection-Route-Optimization
# ♻️ Smart Waste Route Optimization System

**An intelligent, road-based waste collection and route planning system designed to improve collection efficiency through algorithms, data structures, and real-world road routing.**

## 📌 About the Project

The Smart Waste Route Optimization System is a web-based application that helps manage waste collection by prioritizing waste bins, assigning collection vehicles, and generating optimized collection routes.

The system uses data structures and algorithms to determine collection priorities, while the OSRM routing engine calculates actual road distances and routes.

It provides separate interfaces for administrators/users and waste collection personnel, making the collection process easier to manage and track.

## ✨ Key Features

- **Smart Bin Management:** Add and manage waste bins with location and waste-level information.
- **Priority-Based Collection:** Classify bins into LOW, MEDIUM, HIGH, and CRITICAL priority levels.
- **Multiple Optimization Modes:** Balanced, Highest Waste, Shortest Distance, and Fastest Estimated Time.
- **Road-Based Route Planning:** Uses OSRM to calculate real road routes and distances.
- **Vehicle Management:** Assign collection routes based on vehicle availability and capacity.
- **Multi-Trip Planning:** Handles vehicle capacity limits by organizing multiple trips to the depot.
- **Collector Dashboard:** Allows collectors to manage assignments and update collection progress.
- **Collection History:** Tracks completed routes, trips, and collection events.
- **Reports & Analytics:** Displays collection summaries and operational information.
- **Data Structures Visualization:** Demonstrates the data structures used in the system.

## 🧠 Algorithms & Data Structures

The project applies core Computer Science concepts to a practical waste management problem.

| Concept | Purpose |
|---|---|
| Dijkstra's Algorithm | Shortest-path computation |
| Graph | Represents locations and road-distance relationships |
| Priority Queue | Processes bins according to priority |
| Min Heap | Efficient priority-based processing |
| Queue | Maintains bin arrival order |
| Hash Table | Supports efficient data lookup |
| Stack | Demonstrates stack-based operations |

## ⚙️ Technology Stack

**Backend:** Python, Flask

**Frontend:** HTML, CSS, JavaScript

**Database:** SQLite

**Mapping:** Leaflet, OpenStreetMap

**Routing Engine:** OSRM (Open Source Routing Machine)

**Algorithms:** Dijkstra's Algorithm, Priority-Based Scheduling

## 🔄 How It Works

1. Add the depot location and waste bin locations.
2. Enter bin details, including waste quantity and location.
3. Analyze bins based on their priority scores.
4. Select an optimization mode and available collection vehicle.
5. Generate a draft route using road-distance information.
6. Review the generated route on the map.
7. Save the route and assign it to a collector.
8. The collector completes assigned stops and returns to the depot when required.
9. Collection activities are recorded in history and reports.

## 📊 Priority Calculation

The system calculates a priority score using:

**Priority Score =**

`0.60 × Waste Percentage + 0.25 × Closeness + 0.15 × Time Closeness`

Priority categories:

- LOW: 0–50
- MEDIUM: 51–75
- HIGH: 76–90
- CRITICAL: 91–100

The system uses the selected optimization mode to determine the order in which bins are collected.

## 🏗️ Project Structure

```text
smart-waste-route/
│
├── algorithms/       # Dijkstra and distance algorithms
├── data_structures/  # Queue, Stack, Graph, Heap, Hash Table
├── database/         # SQLite database and schema
├── models/           # Application data models
├── routes/           # Flask routes and API endpoints
├── services/         # Business logic and route planning
├── static/           # CSS and JavaScript
├── templates/        # HTML pages
├── tests/            # Workflow tests and mock OSRM
├── utils/            # Priority and travel-time utilities
│
├── app.py            # Application entry point
├── config.py         # Application configuration
└── requirements.txt  # Python dependencies
```

## 🚀 Installation & Setup

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Navigate to the project folder

```bash
cd smart-waste-route
```

### 3. Create a virtual environment

```bash
python -m venv .venv
```

### 4. Activate the environment

**Windows:**

```bash
.venv\Scripts\activate
```

### 5. Install dependencies

```bash
pip install -r requirements.txt
```

### 6. Run the application

```bash
python app.py
```

### 7. Open in browser

```text
http://localhost:5000
```

## 🧪 Running Tests

Run the workflow tests using:

```bash
python -m unittest tests.test_workflow -v
```

The tests use a mock routing server, so the workflow tests do not require a live OSRM connection.

## 🌐 External Services

The project uses the public OSRM demo routing server by default.

Internet access is required for:
- OSRM road routing.
- OpenStreetMap map tiles.
- Leaflet resources.

For real-world deployment, configure your own OSRM routing server.

## 🎯 Project Objective

The main objective is to demonstrate how data structures, algorithms, and real-world road routing can be combined to develop a smarter waste collection management system.

The project aims to improve collection planning, reduce unnecessary travel, manage vehicle capacity, and provide better visibility into waste collection operations.

## 🔮 Future Scope

- Real-time GPS tracking of collection vehicles.
- IoT-enabled smart dustbins.
- Live waste-level monitoring.
- Advanced route optimization.
- Predictive waste generation analysis.
- Integration with municipal waste management systems.

## 👩‍💻 Project Information

**Project Name:** Smart Waste Route Optimization System

**Domain:** Software Development | Data Structures & Algorithms | Smart City Solutions

**Backend:** Python Flask

**Database:** SQLite

---

*Developed as an academic project to apply Data Structures and Algorithms to a real-world waste management challenge.*