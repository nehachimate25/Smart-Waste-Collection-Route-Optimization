/* ==========================================================
   static/js/history.js
   Route -> Trip -> per-bin collection history, a map preview on every route
   card (rebuilt from the route's STORED depot/bin coordinates and OSRM road
   geometry - never from today's bins) and compact chart cards.
   ========================================================== */

let history = { routes: [], legacy: [] };
const openMaps = {};                 // interactive maps inside expanded cards
const previewMaps = {};              // small read-only previews on every card
const snapshotCache = {};            // route_code -> stored map snapshot (a saved route never changes)
const openCodes = new Set();         // cards the user has expanded (kept across auto-refreshes)
let chartScope = "all";              // "all" = completed + planned routes, "completed" = completed only
let lastSignature = "";
let previewObserver = null;
const AUTO_REFRESH_MS = 30000;
const CHARTED_STATUSES = ["COMPLETED", "IN_PROGRESS", "ASSIGNED", "GENERATED"]; // SUPERSEDED / CANCELLED are not charted

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("btn-refresh-history").addEventListener("click", () => loadHistory());
    document.getElementById("chart-route").addEventListener("change", renderCharts);
    document.getElementById("chart-modal-close").addEventListener("click", () => document.getElementById("chart-modal").classList.add("hidden"));
    document.querySelectorAll(".chart-card").forEach(c => c.addEventListener("click", () => expandChart(c.dataset.chart)));
    document.querySelectorAll("[data-scope]").forEach(b => b.addEventListener("click", () => {
        chartScope = b.dataset.scope;
        document.querySelectorAll("[data-scope]").forEach(x => x.classList.toggle("active-mode", x === b));
        renderCharts();
    }));
    loadHistory();
    // pick up new routes / collections without a manual refresh (only while the tab is visible)
    setInterval(() => { if (!document.hidden) loadHistory(true); }, AUTO_REFRESH_MS);
});

async function loadHistory(isAuto = false) {
    const res = await api("/api/history");
    const list = document.getElementById("routes-list");
    if (!res.ok) { if (!isAuto) list.innerHTML = `<p class="empty-row error-text">${escapeHtml(res.error)}</p>`; return; }
    history = res.data;

    // Re-render the (map-heavy) route list only when something actually changed.
    const signature = JSON.stringify(history.routes.map(r => [r.route_code, r.status, r.collected_count, r.total_trips,
        r.trips.map(t => t.status)])) + history.legacy.length;
    if (signature !== lastSignature) {
        lastSignature = signature;
        renderRoutes();
        renderLegacy();
    }

    const sel = document.getElementById("chart-route");
    const keep = sel.value;
    sel.innerHTML = history.routes.map(r => `<option value="${escapeHtml(r.route_code)}">${escapeHtml(r.route_code)} (${escapeHtml(r.status.replace("_", " "))})</option>`).join("")
        || `<option value="">No routes yet</option>`;
    const done = history.routes.filter(r => r.status === "COMPLETED");
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
    else if (done.length) sel.value = done[0].route_code;
    renderCharts();
}

/* ------------------------------------------------------------- list ---- */

function statusBadge(status) {
    const cls = { COMPLETED: "badge-low", IN_PROGRESS: "badge-high", ASSIGNED: "badge-medium", CANCELLED: "badge-critical", SUPERSEDED: "badge-critical" }[status] || "badge-medium";
    return `<span class="badge ${cls}">${escapeHtml(status.replace("_", " "))}</span>`;
}

function renderRoutes() {
    const list = document.getElementById("routes-list");
    Object.keys(previewMaps).forEach(k => { previewMaps[k].remove(); delete previewMaps[k]; });
    Object.keys(openMaps).forEach(k => { openMaps[k].remove(); delete openMaps[k]; });
    if (!history.routes.length) { list.innerHTML = `<div class="card"><p class="empty-row">No routes yet. Create one on the Add Bins &amp; Route page.</p></div>`; return; }
    list.innerHTML = history.routes.map(r => `
        <div class="card route-acc${openCodes.has(r.route_code) ? " open" : ""}" id="acc-${escapeHtml(r.route_code)}">
            <div class="route-acc-head" data-code="${escapeHtml(r.route_code)}">
                <strong style="font-size:1.05rem">Route #${escapeHtml(r.route_code)}</strong>
                <span class="ds-meta">${escapeHtml(r.label)}</span>
                ${statusBadge(r.status)}
                <span class="grow ds-meta">${formatDateTime(r.created_at)} · ${escapeHtml(r.vehicle.vehicle_number || r.vehicle_id)} · ${escapeHtml(r.collector ? r.collector.name : "-")}</span>
                <span>${r.total_trips} trip(s) · ${r.total_bins} bin(s) · ${fmtKg(r.total_waste)} · ${fmtKm(r.total_distance)} · ${fmtMin(r.total_time_min)}</span>
                <span>&#9662;</span>
            </div>
            <div class="route-preview-wrap" data-code="${escapeHtml(r.route_code)}" title="Click to expand route details">
                <div class="route-preview" id="preview-${escapeHtml(r.route_code)}"><p class="empty-row">Loading map...</p></div>
                <div class="route-preview-note ds-meta" id="preview-note-${escapeHtml(r.route_code)}"></div>
            </div>
            <div class="route-acc-body">${routeBody(r)}</div>
        </div>`).join("");
    document.querySelectorAll(".route-acc-head, .route-preview-wrap").forEach(h => h.addEventListener("click", () => toggleRoute(h.dataset.code)));
    document.querySelectorAll("[data-map]").forEach(b => b.addEventListener("click", () => showMap(b.dataset.map)));
    observePreviews();
}

/* Build each preview only when its card scrolls near the viewport (keeps a long history light). */
function observePreviews() {
    if (previewObserver) previewObserver.disconnect();
    previewObserver = new IntersectionObserver(entries => entries.forEach(e => {
        if (e.isIntersecting) { previewObserver.unobserve(e.target); renderPreview(e.target.dataset.code); }
    }), { rootMargin: "200px" });
    document.querySelectorAll(".route-preview-wrap").forEach(el => previewObserver.observe(el));
}

function routeBody(r) {
    const versions = r.versions.length > 1
        ? `<p class="ds-meta">Versions: ${r.versions.map(v => `${escapeHtml(v.route_code)} (${v.version === 1 ? "Original" : "Updated"}, ${escapeHtml(v.status)})`).join(" → ")}</p>` : "";
    return `${versions}
        <p><button class="btn btn-small" data-map="${escapeHtml(r.route_code)}">Show road route on map</button>
        <span class="ds-meta">Priority mode: ${escapeHtml(r.priority_mode || "-")}</span></p>
        <div id="map-wrap-${escapeHtml(r.route_code)}"></div>
        ${r.trips.map(tripBlock).join("")}`;
}

function tripBlock(t) {
    const bins = t.steps.filter(s => s.step_type === "BIN");
    const chain = ["Depot", ...bins.map(b => b.location_name), "Depot"].map(escapeHtml).join(" &rarr; ");
    const ev = t.depot_event;
    return `
    <div class="trip-block">
        <div class="trip-head"><strong>Trip ${t.trip_number}</strong> ${statusBadge(t.status)}
            <span class="ds-meta">${fmtKg(t.planned_waste_kg)} of ${fmtKg(t.capacity_kg)} · ${fmtKm(t.total_distance_km)} · ${fmtMin(t.total_time_min)}</span></div>
        <p class="ds-meta">${chain}</p>
        <table class="data-table step-table">
            <thead><tr><th>#</th><th>Bin</th><th>Priority</th><th>Collected at</th><th>Waste</th><th>Distance travelled</th><th>Segment</th><th>Est. time</th><th>Actual time</th><th>Load after</th></tr></thead>
            <tbody>${bins.map(s => `
                <tr><td>${s.sequence_number}</td><td>${escapeHtml(s.location_name)}</td>
                <td><span class="badge ${priorityBadgeClass(s.priority)}">${escapeHtml(s.priority || "")}</span></td>
                <td>${s.collected_at ? formatTime(s.collected_at) : `<span class="ds-meta">${escapeHtml(s.status.toLowerCase())}</span>`}</td>
                <td>${fmtKg(s.waste_collected_kg !== undefined ? s.waste_collected_kg : s.planned_waste_kg)}</td>
                <td>${fmtKm(s.cumulative_distance_km)}</td><td>${fmtKm(s.segment_distance_km)}</td>
                <td>${fmtMin(s.segment_time_min)}</td><td>${s.actual_time_min !== null && s.actual_time_min !== undefined ? s.actual_time_min + " min" : "-"}</td>
                <td>${fmtKg(s.actual_load_after_kg !== null && s.actual_load_after_kg !== undefined ? s.actual_load_after_kg : s.load_after_kg)}</td></tr>`).join("")}
            </tbody>
        </table>
        ${ev ? `<p class="depot-panel"><strong>Return to Depot</strong> — ${fmtKm(ev.return_distance_km)} · ${fmtMin(ev.return_time_min)} ·
            waste unloaded ${fmtKg(ev.unloaded_kg)} · vehicle load ${fmtKg(ev.vehicle_load_after_kg)} · ${formatTime(ev.occurred_at)}
            <span class="ds-meta">(${ev.reason === "CAPACITY" ? "vehicle full, continued with next trip" : "final return"})</span></p>`
            : `<p class="ds-meta">Return to depot: ${fmtKm(t.steps[t.steps.length - 1].segment_distance_km)} · ${fmtMin(t.steps[t.steps.length - 1].segment_time_min)} (planned)</p>`}
    </div>`;
}

function toggleRoute(code) {
    const acc = document.getElementById(`acc-${code}`);
    acc.classList.toggle("open");
    if (acc.classList.contains("open")) openCodes.add(code); else openCodes.delete(code);
}

/* The stored snapshot of a route: depot + bins + OSRM road geometry exactly as saved. */
async function getSnapshot(code) {
    if (snapshotCache[code]) return snapshotCache[code];
    const res = await api(`/api/history/${encodeURIComponent(code)}/map`);
    if (!res.ok) return { error: res.error };
    snapshotCache[code] = res.data;
    return res.data;
}

const OSM_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

function drawSnapshot(map, snap, { tooltips }) {
    L.tileLayer(OSM_TILES, { attribution: "&copy; OpenStreetMap contributors", maxZoom: 19 }).addTo(map);
    const group = L.layerGroup().addTo(map);
    const { bounds, missing } = RouteView.drawTrips(map, group, snap.trips);   // road geometry only, never straight lines
    const depot = L.marker([snap.depot.latitude, snap.depot.longitude], { icon: RouteView.depotIcon() }).addTo(map);
    if (tooltips) depot.bindTooltip(snap.depot.name || "Depot");
    let all = bounds ? bounds.extend([snap.depot.latitude, snap.depot.longitude]) : L.latLngBounds([[snap.depot.latitude, snap.depot.longitude]]);
    snap.trips.forEach(t => t.steps.filter(s => s.step_type === "BIN").forEach(s => {
        const m = L.marker([s.latitude, s.longitude], { icon: RouteView.binIcon(s.sequence_number, s.priority) }).addTo(map);
        if (tooltips) m.bindTooltip(`${s.sequence_number}. ${s.location_name}`);
        all.extend([s.latitude, s.longitude]);
    }));
    if (all.isValid() && all.getNorthEast().distanceTo(all.getSouthWest()) > 1) map.fitBounds(all.pad(0.15)); else map.setView([snap.depot.latitude, snap.depot.longitude], 15);
    return missing;
}

async function renderPreview(code) {
    const el = document.getElementById(`preview-${code}`);
    const note = document.getElementById(`preview-note-${code}`);
    if (!el || previewMaps[code]) return;
    const snap = await getSnapshot(code);
    if (snap.error) { el.innerHTML = `<p class="empty-row error-text">${escapeHtml(snap.error)}</p>`; return; }
    if (!document.getElementById(`preview-${code}`)) return;   // list was re-rendered meanwhile
    el.innerHTML = "";
    const map = L.map(el, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
                            boxZoom: false, keyboard: false, touchZoom: false });
    previewMaps[code] = map;
    drawSnapshot(map, snap, { tooltips: false });
    const bins = snap.trips.reduce((n, t) => n + t.steps.filter(s => s.step_type === "BIN").length, 0);
    note.textContent = snap.geometry_complete
        ? `Saved road route · ${snap.trips.length} trip(s) · ${bins} bin(s) · ${snap.depot.name || "Depot"}`
        : `Road geometry was not stored for ${snap.segments_missing_geometry} segment(s) of this older route; only locations are shown.`;
}

async function showMap(code) {
    const wrap = document.getElementById(`map-wrap-${code}`);
    if (openMaps[code]) { openMaps[code].remove(); delete openMaps[code]; wrap.innerHTML = ""; return; }
    const snap = await getSnapshot(code);
    if (snap.error) { showToast(snap.error, "error"); return; }
    wrap.innerHTML = `<div class="history-map" id="map-${code}"></div>`;
    const map = L.map(`map-${code}`);
    openMaps[code] = map;
    const missing = drawSnapshot(map, snap, { tooltips: true });
    if (missing) showToast(`${missing} segment(s) have no stored road geometry.`, "info");
}

function renderLegacy() {
    const el = document.getElementById("legacy-section");
    if (!history.legacy.length) { el.innerHTML = ""; return; }
    el.innerHTML = `<div class="card"><h3>Earlier collections (original one-shot pipeline)</h3>
        <table class="data-table"><thead><tr><th>Date</th><th>Vehicle</th><th>Bins</th><th>Waste</th><th>Distance (straight-line, legacy)</th></tr></thead><tbody>
        ${history.legacy.map(h => `<tr><td>${escapeHtml(h.date)}</td><td><code>${escapeHtml(h.vehicle_id)}</code></td><td>${h.collected_bins.length}</td><td>${fmtKg(h.total_waste)}</td><td>${fmtKm(h.total_distance)}</td></tr>`).join("")}
        </tbody></table></div>`;
}

/* ----------------------------------------------------------- charts ---- */

/* Routes that feed the per-route charts: oldest -> newest, last 10. Superseded/cancelled versions are
   excluded (a newer version replaced them), so nothing is double counted. */
function chartRoutes() {
    const wanted = chartScope === "completed" ? ["COMPLETED"] : CHARTED_STATUSES;
    return history.routes.filter(r => wanted.includes(r.status)).slice().reverse().slice(-10);
}

function emptyMessage(what) {
    if (!history.routes.length) return "No routes saved yet";
    return chartScope === "completed" ? `No completed routes yet - switch to "All saved routes" to see planned ${what}` : `No ${what} available`;
}

function chartHtml(kind) {
    const routes = chartRoutes();
    const kindOf = r => (r.status === "COMPLETED" ? "completed" : "planned");
    // routes with a missing/zero figure are skipped instead of drawing a misleading zero bar
    const withValue = key => routes.filter(r => Number(r[key]) > 0);
    const selected = history.routes.find(r => r.route_code === document.getElementById("chart-route").value);
    const steps = selected ? selected.trips.flatMap(t => t.steps) : [];
    switch (kind) {
        case "distance": { const rs = withValue("total_distance"); return Charts.bar({ labels: rs.map(r => r.route_code), values: rs.map(r => r.total_distance), unit: "km", color: "#3b82f6", kinds: rs.map(kindOf), emptyMsg: emptyMessage("distance data") }); }
        case "waste": { const rs = withValue("total_waste"); return Charts.bar({ labels: rs.map(r => r.route_code), values: rs.map(r => r.total_waste), unit: "kg", color: "#22c55e", kinds: rs.map(kindOf), emptyMsg: emptyMessage("waste data") }); }
        case "time": { const rs = withValue("total_time_min"); return Charts.bar({ labels: rs.map(r => r.route_code), values: rs.map(r => r.total_time_min), unit: "min", color: "#f59e0b", kinds: rs.map(kindOf), emptyMsg: emptyMessage("travel-time data") }); }
        case "trips": {
            const per = {};
            routes.forEach(r => r.trips.forEach(t => {
                const k = r.vehicle.vehicle_number || r.vehicle_id;
                per[k] = per[k] || { done: 0, planned: 0 };
                if (t.status === "COMPLETED") per[k].done++; else per[k].planned++;
            }));
            const labels = Object.keys(per);
            const series = [{ name: "Completed", color: "#a855f7", values: labels.map(k => per[k].done) }];
            if (chartScope !== "completed") series.push({ name: "Planned", color: "#a855f7", planned: true, values: labels.map(k => per[k].planned) });
            return Charts.stacked({ labels, series, unit: "trips", emptyMsg: emptyMessage("trips") });
        }
        case "sequence": {
            const items = steps.filter(s => s.step_type === "BIN").sort((a, b) => a.sequence_number - b.sequence_number)
                .map(s => {
                    const collected = s.status === "COLLECTED";
                    return { label: s.location_name, number: s.sequence_number, planned: !collected, color: PRIORITY_HEX[s.priority],
                        time: collected ? formatTime(s.collected_at) : "planned",
                        sub: `${fmtKg(collected && s.waste_collected_kg !== undefined ? s.waste_collected_kg : s.planned_waste_kg)} · ${fmtKm(s.cumulative_distance_km)} travelled` };
                });
            return Charts.timeline(items, selected ? "This route has no bins" : "No route selected");
        }
        case "load": {
            const labels = [], values = [];
            (selected ? selected.trips : []).forEach(t => t.steps.forEach(s => {
                if (s.step_type === "DEPOT_START") { labels.push("Start"); values.push(s.load_after_kg); }
                else if (s.step_type === "BIN") { labels.push(s.location_name); values.push(s.status === "COLLECTED" && s.actual_load_after_kg !== null && s.actual_load_after_kg !== undefined ? s.actual_load_after_kg : s.load_after_kg); }
                else if (s.step_type === "DEPOT_RETURN") { labels.push("Depot"); values.push(0); }
            }));
            return Charts.line({ labels, values, unit: "kg", color: "#22d3ee", emptyMsg: selected ? "No stops in this route" : "No route selected" });
        }
    }
    return "";
}

function renderCharts() {
    document.querySelectorAll(".chart-card").forEach(c => { c.querySelector(".chart-body").innerHTML = chartHtml(c.dataset.chart); });
}

function expandChart(kind) {
    const card = document.querySelector(`.chart-card[data-chart="${kind}"]`);
    document.getElementById("chart-modal-title").textContent = card.querySelector("h4").firstChild.textContent.trim();
    document.getElementById("chart-modal-body").innerHTML = chartHtml(kind);
    document.getElementById("chart-modal").classList.remove("hidden");
}
