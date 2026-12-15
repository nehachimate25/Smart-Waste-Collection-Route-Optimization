/* ==========================================================
   static/js/data_structures.js
   Renders the educational worked examples on the Data Structures page.

   The data comes from /api/data-structures/examples: a FIXED sample (one depot,
   five bins) run through the project's real classes. Nothing on this page reads
   the application's database, so its cost does not depend on how many bins exist.
   The only other request is the interactive Dijkstra demo, which also runs on
   the fixed sample graph.
   ========================================================== */

document.addEventListener("DOMContentLoaded", () => {
    loadExamples();
    document.getElementById("btn-run-dijkstra").addEventListener("click", runDijkstra);
});

async function loadExamples() {
    try {
        const res = await fetch("/api/data-structures/examples");
        const body = await res.json();
        if (!body.success) throw new Error(body.error);
        const d = body.data;
        renderSample(d.sample_bins);
        renderGraph(d.graph);
        renderPriorityQueue(d.priority_queue);
        document.getElementById("queue-example").innerHTML = `
            <p class="ds-meta">Requests arrive in this order: ${codes(d.queue.arrival_order)}</p>${stepTable(d.queue.steps)}`;
        document.getElementById("stack-example").innerHTML = stepTable(d.stack.steps);
        renderHashTable(d.hash_table);
        document.getElementById("list-array-example").innerHTML = stepTable(d.list_array.steps);
        document.getElementById("classes-example").innerHTML = stepTable(d.classes.steps);
        setupDijkstra(d.dijkstra);
    } catch (err) {
        console.error("Failed to load the Data Structures examples:", err);
        document.querySelectorAll("[id$='-example'], #sample-data").forEach(el => {
            el.innerHTML = `<p class="empty-row error-text">Could not load the examples: ${escapeHtml(err.message)}</p>`;
        });
    }
}

function codes(list) {
    return list.map(x => `<code>${escapeHtml(x)}</code>`).join(" &rarr; ");
}

/* [{operation, result}] -> a small "operation | result" table */
function stepTable(steps) {
    const show = v => (Array.isArray(v) ? `[${v.map(escapeHtml).join(", ")}]` : escapeHtml(v));
    return `
        <table class="data-table">
            <thead><tr><th>Operation</th><th>Result</th></tr></thead>
            <tbody>${steps.map(s => `<tr><td><code>${escapeHtml(s.operation)}</code></td><td>${show(s.result)}</td></tr>`).join("")}</tbody>
        </table>`;
}

function renderSample(bins) {
    document.getElementById("sample-data").innerHTML = `
        <table class="data-table">
            <thead><tr><th>Bin</th><th>Name</th><th>Waste level</th><th>Priority</th></tr></thead>
            <tbody>${bins.map(b => `
                <tr><td><code>${escapeHtml(b.bin_id)}</code></td><td>${escapeHtml(b.name)}</td><td>${b.waste_level}%</td>
                <td><span class="badge ${priorityBadgeClass(b.priority)}">${escapeHtml(b.priority)}</span></td></tr>`).join("")}
            </tbody>
        </table>
        <p class="ds-meta">Priority bands: LOW 0-50% &middot; MEDIUM 51-75% &middot; HIGH 76-90% &middot; CRITICAL 91-100%.</p>`;
}

function renderGraph(g) {
    const vertices = Object.keys(g.adjacency_list);
    document.getElementById("graph-example").innerHTML = `
        <p class="ds-meta">${g.vertex_count} vertices &middot; ${g.edge_count} edges &middot; ${g.is_connected ? "connected" : "NOT connected"}</p>
        <ul class="adjacency-list">
            ${vertices.map(v => `
                <li><strong>${escapeHtml(v)}</strong>
                    <ul>${g.adjacency_list[v].map(e => `<li>&rarr; ${escapeHtml(e.neighbor)} : ${e.distance_km} km</li>`).join("")}</ul>
                </li>`).join("")}
        </ul>
        ${stepTable(g.steps)}`;
}

function renderPriorityQueue(pq) {
    const el = document.getElementById("priority-queue-example");
    el.innerHTML = `
        <p class="ds-meta">Weights (lower = collected sooner): ${Object.entries(pq.weights).map(([k, v]) => `${escapeHtml(k)} = ${v}`).join(" &middot; ")}</p>
        ${stepTable(pq.pushes)}
        <p><strong>Heap array (index order):</strong> ${pq.heap_array.map((h, i) => `<code>[${i}] ${escapeHtml(h.bin_id)}:${h.weight}</code>`).join(" ")}</p>
        <p><strong>peek():</strong> ${escapeHtml(pq.peek.bin_id)} (weight ${pq.peek.weight})</p>
        <p><strong>Repeated pop() gives the collection order:</strong></p>
        <ol class="ds-ordered-list">
            ${pq.pop_order.map(p => `<li>${escapeHtml(p.bin_id)} <span class="ds-meta">(${p.level}% &middot; ${escapeHtml(p.priority)} &middot; weight ${p.weight})</span></li>`).join("")}
        </ol>
        <p class="ds-meta">BIN-A and BIN-E share weight 4; they leave in the order they were pushed (the heap breaks ties by insertion order).</p>`;
}

function renderHashTable(ht) {
    document.getElementById("hash-table-example").innerHTML = `
        <p class="ds-meta">${ht.bucket_count} buckets &middot; ${ht.rows.length} items stored</p>
        <table class="data-table">
            <thead><tr><th>Key</th><th>Hash (bucket)</th><th>Stored value</th></tr></thead>
            <tbody>${ht.rows.map(r => `
                <tr><td><code>${escapeHtml(r.key)}</code></td>
                <td>${r.hash}${r.collision ? ' <span class="badge badge-medium">collision bucket</span>' : ""}</td>
                <td>${escapeHtml(String(r.value).replace(/^'|'$/g, ""))}</td></tr>`).join("")}
            </tbody>
        </table>
        ${stepTable(ht.steps)}`;
}

/* ------------------------------------------------------------ Dijkstra ---- */

function setupDijkstra(info) {
    const options = info.vertices.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
    const start = document.getElementById("dijkstra-start");
    const dest = document.getElementById("dijkstra-destination");
    start.innerHTML = options;
    dest.innerHTML = options;
    start.value = info.default_start;
    dest.value = info.default_destination;
    document.getElementById("dijkstra-edges").innerHTML =
        "Sample roads: " + info.edges.map(e => `${escapeHtml(e.from)}&ndash;${escapeHtml(e.to)} ${e.distance_km} km`).join(" &middot; ");
}

async function runDijkstra() {
    const start = document.getElementById("dijkstra-start").value;
    const destination = document.getElementById("dijkstra-destination").value;
    const resultEl = document.getElementById("dijkstra-result");
    if (!start || !destination) { alert("Choose both a start and a destination."); return; }

    resultEl.classList.remove("hidden");
    resultEl.textContent = "Running Dijkstra...";
    try {
        const res = await fetch("/api/data-structures/examples/shortest-path", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ start, destination }),
        });
        const body = await res.json();
        if (!body.success) throw new Error(body.error);
        const data = body.data;
        if (!data.reachable) {
            resultEl.innerHTML = `<strong>${escapeHtml(start)} &rarr; ${escapeHtml(destination)}</strong>: not reachable.`;
            return;
        }
        resultEl.innerHTML = `
            <strong>Shortest Distance:</strong> ${data.distance} km<br>
            <strong>Path:</strong> ${data.path.map(escapeHtml).join(" &rarr; ")}<br>
            <strong>Visited Nodes (in order):</strong> ${data.visited_nodes.map(escapeHtml).join(", ")}<br>
            <strong>Shortest distance from ${escapeHtml(start)} to every location:</strong>
            ${Object.entries(data.distances).map(([v, d]) => `${escapeHtml(v)} = ${d === null ? "unreachable" : d + " km"}`).join(" &middot; ")}`;
    } catch (err) {
        resultEl.textContent = "Error: " + err.message;
    }
}
