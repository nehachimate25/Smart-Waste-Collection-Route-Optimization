/* ==========================================================
   static/js/dashboard.js
   Renders the stat cards (Section 22 of the spec), the active routes, the
   bin monitoring grid and a simple priority breakdown chart.

   NOTE: the priority chart is built with plain HTML/CSS bars,
   not a charting library - matches the spec's "Include simple
   charts only where useful. Do not make the dashboard overly
   complicated" instruction, and needs zero extra dependencies.
   ========================================================== */

const CARD_DEFINITIONS = [
    { key: "total_bins", label: "Total Bins" },
    { key: "critical_bins", label: "Critical Bins", tone: "critical" },
    { key: "high_priority_bins", label: "High Priority Bins", tone: "high" },
    { key: "total_vehicles", label: "Total Vehicles" },
    { key: "available_vehicles", label: "Available Vehicles", tone: "low" },
    { key: "total_waste_kg", label: "Total Waste (kg)" },
    { key: "pending_requests", label: "Pending Requests" },
    { key: "completed_collections", label: "Completed Collections" },
    { key: "active_routes", label: "Active Routes" },
    { key: "total_distance_km", label: "Total Distance (km)" },
];

const PRIORITY_COLORS = {
    LOW: "var(--color-low)",
    MEDIUM: "var(--color-medium)",
    HIGH: "var(--color-high)",
    CRITICAL: "var(--color-critical)",
};

document.addEventListener("DOMContentLoaded", () => {
    loadDashboard();
    loadWelcome();
    loadActiveRoutes();
    loadBinsGrid(true);
    document.getElementById("btn-refresh-dashboard").addEventListener("click", loadDashboard);
    document.getElementById("btn-filter-mine").addEventListener("click", () => setBinsFilter(true));
    document.getElementById("btn-filter-all").addEventListener("click", () => setBinsFilter(false));
});

async function loadWelcome() {
    try {
        const res = await fetch("/api/auth/me");
        const body = await res.json();
        if (body.data && body.data.role === "user") {
            document.getElementById("dashboard-welcome").textContent = `Welcome, ${body.data.full_name}`;
        }
    } catch (err) { /* non-critical */ }
}

function priorityBadgeClass(priority) {
    return { LOW: "badge-low", MEDIUM: "badge-medium", HIGH: "badge-high", CRITICAL: "badge-critical" }[priority] || "badge-low";
}

async function loadActiveRoutes() {
    const el = document.getElementById("active-routes-list");
    try {
        const res = await fetch("/api/routes");
        const body = await res.json();
        const active = body.data.filter(r => ["GENERATED", "ASSIGNED", "IN_PROGRESS"].includes(r.status));
        if (active.length === 0) {
            el.innerHTML = `<p class="empty-row">No active routes right now.</p>`;
            return;
        }
        el.innerHTML = active.map(r => `
            <div class="route-summary-row">
                <span><strong>${escapeHtml(r.route_code)}</strong> ${escapeHtml(r.label)} - ${r.total_bins} bin(s), ${r.total_trips} trip(s), ${fmtKm(r.total_distance)}</span>
                <span class="badge badge-high">${escapeHtml(r.status.replace("_", " "))}</span>
                <a href="/history" class="btn btn-small">View in History</a>
            </div>
        `).join("");
    } catch (err) {
        el.innerHTML = `<p class="empty-row error-text">${err.message}</p>`;
    }
}

let showingMine = true;
function setBinsFilter(mine) {
    showingMine = mine;
    document.getElementById("btn-filter-mine").classList.toggle("active-mode", mine);
    document.getElementById("btn-filter-all").classList.toggle("active-mode", !mine);
    loadBinsGrid(mine);
}

/* Last-updated text: updated_at is local ISO time; legacy rows only have created_at (UTC, "YYYY-MM-DD HH:MM:SS"). */
function binLastUpdated(b) {
    if (b.updated_at) return `Updated ${formatDateTime(b.updated_at)}`;
    if (b.created_at) return `Added ${formatDateTime(String(b.created_at).replace(" ", "T") + "Z")}`;
    return "Update time not recorded";
}

function binCard(b) {
    const level = Math.max(0, Math.min(100, Number(b.waste_level) || 0));
    const color = PRIORITY_COLORS[b.priority] || PRIORITY_COLORS.LOW;
    return `
        <div class="bin-card">
            <div class="bin-card-body">
                <div class="bin-card-title"><strong>${escapeHtml(b.bin_id)}</strong><span class="bin-card-name">${escapeHtml(b.name)}</span></div>
                <div class="bin-level">
                    <div class="bin-level-track"><div class="bin-level-fill" style="width:${level}%; background:${color}"></div></div>
                    <span class="bin-level-text">${level.toFixed(0)}%</span>
                </div>
                <div class="ds-meta">${escapeHtml(b.current_waste_kg)} / ${escapeHtml(b.maximum_capacity_kg)} kg</div>
                <div class="bin-card-badges">
                    <span class="badge ${priorityBadgeClass(b.priority)}">${escapeHtml(b.priority)}</span>
                    <span class="badge badge-medium">${escapeHtml(b.status)}</span>
                </div>
                <div class="ds-meta bin-card-updated">${escapeHtml(binLastUpdated(b))}</div>
            </div>
        </div>`;
}

async function loadBinsGrid(mine) {
    const grid = document.getElementById("my-bins-grid");
    try {
        const res = await fetch(mine ? "/api/bins/mine" : "/api/bins");
        const body = await res.json();
        if (!body.success) {
            grid.innerHTML = `<p class="empty-row error-text">${body.error}</p>`;
            return;
        }
        if (body.data.length === 0) {
            grid.innerHTML = `<p class="empty-row">${mine ? "You haven't reported any bins yet." : "No bins yet."}</p>`;
            return;
        }
        grid.innerHTML = body.data.map(binCard).join("");
    } catch (err) {
        grid.innerHTML = `<p class="empty-row error-text">${err.message}</p>`;
    }
}

async function loadDashboard() {
    await Promise.all([loadStats(), loadBinsGrid(showingMine)]);
}

async function loadStats() {
    const grid = document.getElementById("stat-cards-grid");
    try {
        const res = await fetch("/api/dashboard");
        const body = await res.json();
        if (!body.success) throw new Error(body.error);

        renderStatCards(body.data);
        renderPriorityChart(body.data.priority_breakdown);
    } catch (err) {
        grid.innerHTML = `<div class="empty-row error-text">Error loading dashboard: ${err.message}</div>`;
    }
}

function renderStatCards(stats) {
    const grid = document.getElementById("stat-cards-grid");
    grid.innerHTML = CARD_DEFINITIONS.map(def => `
        <div class="stat-card ${def.tone ? 'stat-card-' + def.tone : ''}">
            <div class="stat-value">${stats[def.key]}</div>
            <div class="stat-label">${def.label}</div>
        </div>
    `).join("");
}

function renderPriorityChart(breakdown) {
    const container = document.getElementById("priority-chart");
    const levels = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]; // most urgent first
    const maxCount = Math.max(1, ...levels.map(l => breakdown[l] || 0)); // avoid divide-by-zero

    container.innerHTML = levels.map(level => {
        const count = breakdown[level] || 0;
        const widthPct = (count / maxCount) * 100;
        return `
            <div class="priority-bar-row">
                <span class="priority-bar-label">${level}</span>
                <div class="priority-bar-track">
                    <div class="priority-bar-fill" style="width: ${widthPct}%; background: ${PRIORITY_COLORS[level]};"></div>
                </div>
                <span class="priority-bar-count">${count}</span>
            </div>
        `;
    }).join("");
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}
