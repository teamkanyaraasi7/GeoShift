const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const [page, id, tab = ""] = location.pathname.slice(1).split("/");
const main = $("#content"),
  read = (k, f) => JSON.parse(localStorage.getItem("shift-" + k)) ?? f,
  save = (k, x) => localStorage.setItem("shift-" + k, JSON.stringify(x));
const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const pref = read("prefs", {}),
  locations = read("places", []),
  go = (url) => location.assign(url);
let sites, stages, d, c, results, timeout;
function warn(e) {
  let o = $("output");
  o.textContent = e.message || e;
  o.hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => (o.hidden = true), 4600);
}
window.onunhandledrejection = (e) => warn(e.reason);
async function api(url, body, method = body ? "POST" : "GET") {
  const res = await fetch("/api/" + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error((await res.json()).detail || "Request failed");
  return res.json();
}
const num = (x) =>
    x.toLocaleString("en", { maximumFractionDigits: x < 1 ? 4 : 2 }),
  area = (n) => (pref.unit === "ha" ? num(n * 100) + " ha" : num(n) + " km²"),
  pct = (n, m) => (m ? ((100 * n) / m).toFixed(1) + "%" : "—");
const link = (url, label, cl = "") =>
  `<a class="btn ${cl}" href="${url}">${label}</a>`;
const opts = (a, v) =>
  a
    .map((x) => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`)
    .join("");
const line = (a, b) => `<div class="line"><span>${a}</span><b>${b}</b></div>`;
const heading = (title, action = "") => {
  $("header").innerHTML = `<h1>${title}</h1>${action}`;
  document.title = $("h1").textContent + " · GeoShift";
};
const nav = [
  [
    "dashboard",
    "Dashboard",
    "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  ],
  [
    "explorer",
    "Geo Explorer",
    "M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15",
  ],
  ["analysis/new", "New analysis", "M12 4v16M4 12h16"],
  ["history", "History", "M3 11a9 9 0 1 1 2 7M3 4v7h6m3-5v6l4 3"],
  [
    "locations",
    "Saved places",
    "M12 22Q-4 6 12 2Q28 6 12 22ZM9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  ],
  [
    "how-it-works",
    "How it works",
    "M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3zM12 6v15",
  ],
  ["about", "About", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v6m0-10v1"],
  [
    "settings",
    "Settings",
    "M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zm5 10h4v4h-4z",
  ],
];
$("nav").innerHTML = nav
  .map(
    ([u, l, p]) =>
      `<a href="/${u}" class="${u.split("/")[0] === page ? "active" : ""}"><svg width="19" height="19" viewBox="0 0 24 24"><path d="${p}"/></svg>${l}</a>`,
  )
  .join("");
function fresh(key) {
  let s = sites[key];
  return {
    key,
    ring: s.boundary,
    a: s.obs[0].date,
    b: s.obs.at(-1).date,
    objective: "All land cover",
    threshold: 0.55,
    cloud: pref.cloud ?? 100,
  };
}
function draft(x) {
  d = x;
  c = sites[x.key];
  save("draft", d);
}
async function run(x) {
  const j = await api("jobs", x);
  go("/analysis/" + j.id + "/processing");
}
const regionTiles = () =>
  Object.values(sites)
    .map(
      (s, i) =>
        `<button class="region ${s === c ? "selected" : ""}" data-region="${s.key}"><img src="${s.obs.at(-1).preview}" alt=""><span>${s.name}<small>${s.country}</small></span>↗</button>`,
    )
    .join("");
function rows(rs) {
  return (
    rs
      .map(
        (r) =>
          `<article data-id="${r.id}"><a class="record" href="/analysis/${r.id}"><img src="${r.frames.at(-1).preview}" alt=""><span>${esc(r.name)}<small>${r.config.a} → ${r.config.b} · ${area(r.area)} · ${sites[r.config.key].name} · saved ${r.created.slice(0, 10)}</small></span><em>Complete</em> ↗</a>${page === "history" ? '<div class="row"><button>Rename</button><button>Duplicate</button><button>Run again</button><button>Delete</button><a class="btn" href="/api/results/' + r.id + '/report.pdf">PDF ↓</a></div>' : ""}</article>`,
      )
      .join("") || "<p>No saved analyses yet. Select a study area to begin.</p>"
  );
}
const ll = (ring) => ring.map(([x, y]) => [y, x]);
function mapView() {
  const home = page === "dashboard";
  const editIndex = new URLSearchParams(location.search).get("edit");
  const editing = editIndex !== null && locations[editIndex]?.key === c.key;
  if (!home)
    save(
      "recent",
      [c.key, ...read("recent", []).filter((k) => k !== c.key)].slice(0, 4),
    );
  heading(
    home
      ? pref.name
        ? "Welcome, " + esc(pref.name)
        : "Observation atlas"
      : "Geo Explorer",
    home
      ? link("/analysis/new", "＋ New analysis", "lime")
      : link("/locations", "Saved places ↗"),
  );
  main.innerHTML = `<div class="split"><div class="mapbox"><div id="map"></div><div class="float"><b>${home ? "Study sites" : c.name}</b><button id="reset">Reset</button><button id="full" aria-label="Fullscreen">⛶</button></div><span id="coords"></span></div>
 <div class="panel">${
   home
     ? `<label>Sentinel-2 L2A &nbsp; / &nbsp; 2019 — 2026</label><h2>Pick a landscape</h2>${regionTiles()}<hr>${line("Completed studies", results.length)}${line("Area incl. repeats", area(results.reduce((n, r) => n + r.area, 0)))}${line("Distinct transitions", new Set(results.flatMap((r) => r.transitions.map((t) => t.code))).size)}`
     : `<label for="search">Find a site or enter lat, lon</label><form class="row"><input list="names" id="search" placeholder="Dubai or 25.12, 55.13" required><datalist id="names">${opts(Object.values(sites).map((s) => s.name))}</datalist><button>Find</button></form>
 <select id="base" aria-label="Map layer">${opts(["Satellite", "Street", "Terrain"])}</select>
 <h2>Study boundary</h2><div class="row"><button id="rect">Rectangle</button><button id="poly">Polygon</button><button id="clear">Clear</button></div>
 <p id="hint">Drag a vertex to edit. Coverage is limited to the outlined square.</p>
 <div class="row"><button id="finish" hidden>Finish shape</button><button id="whole">Entire scene</button><button id="import">Import boundary</button><input type="file" hidden accept=".geojson,.json,.kml"></div>
 <div id="measure"></div><div class="row"><button id="pin">${editing ? "Update" : "Save"}</button><button class="lime" id="analyze">Analyze area ↗</button></div>`
 }</div></div>
 ${
   home
     ? `<header><h2>Recent analyses</h2>${link("/history", "View history →")}</header>${rows(results.slice(0, 3))}${
         read("recent", []).length
           ? '<h2>Recently explored</h2><div class="row">' +
             read("recent", [])
               .map(
                 (k) =>
                   `<button data-region="${k}">${sites[k].name} ↗</button>`,
               )
               .join("") +
             "</div>"
           : ""
       }`
     : `<h2>Available regions</h2><div class="tiles">${regionTiles()}</div>`
 }`;
  all("[data-region]").forEach(
    (b) =>
      (b.onclick = () => {
        draft(fresh(b.dataset.region));
        go("/explorer");
      }),
  );
  const m = L.map("map", {
    crs: home ? L.CRS.EPSG4326 : L.CRS.EPSG3857,
    zoomControl: false,
    zoomSnap: 0.1,
    minZoom: home ? 0 : 5,
    attributionControl: false,
  });
  L.control.zoom({ position: "bottomright" }).addTo(m);
  const focus = () =>
    m.fitBounds(
      home
        ? [
            [-37, -74],
            [56, 83],
          ]
        : ll(c.boundary),
      { padding: [28, 55], animate: false },
    );
  focus();
  $("#reset").onclick = focus;
  $("#full").onclick = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : $(".mapbox").requestFullscreen();
  new ResizeObserver(() => {
    m.invalidateSize();
    if (home) focus();
  }).observe($("#map"));
  m.on(
    "mousemove",
    (e) =>
      ($("#coords").textContent =
        e.latlng.lat.toFixed(4) + "°, " + e.latlng.lng.toFixed(4) + "°"),
  );
  if (home) {
    L.imageOverlay("/data/world.svg", [
      [-90, -180],
      [90, 180],
    ]).addTo(m);
    for (const s of Object.values(sites)) {
      let count = results.filter((r) => r.config.key === s.key).length;
      L.marker(L.latLngBounds(ll(s.boundary)).getCenter(), {
        icon: L.divIcon({
          className: "dot " + s.key,
          html: `<span><img alt="" src="${s.obs.at(-1).preview}">${s.name}${count ? " · " + count : ""}</span>`,
        }),
      })
        .addTo(m)
        .on("click", () => $(`[data-region="${s.key}"]`).click());
    }
    for (const p of locations)
      L.polygon(ll(p.ring))
        .addTo(m)
        .bindTooltip(document.createTextNode(p.name));
    return;
  }
  L.control.scale({ imperial: false }).addTo(m);
  L.control.attribution({ prefix: false }).addTo(m);
  const scene = L.imageOverlay(c.obs.at(-1).preview, ll(c.boundary), {
    attribution: "Copernicus Sentinel · " + c.obs.at(-1).date,
    interactive: false,
  }).addTo(m);
  function align() {
    const [se, ne, nw, sw] = ll(c.boundary).map((p) => m.latLngToLayerPoint(p));
    const img = scene.getElement();
    img.style.cssText = `width:512px;height:512px;transform-origin:0 0;transform:matrix(${(ne.x - nw.x) / 512},${(ne.y - nw.y) / 512},${(sw.x - nw.x) / 512},${(sw.y - nw.y) / 512},${nw.x},${nw.y});`;
  }
  align();
  m.on("viewreset zoom moveend", align);
  let layer = scene;
  $("#base").onchange = (e) => {
    m.removeLayer(layer);
    let street = e.target.value === "Street";
    layer =
      e.target.value === "Satellite"
        ? scene
        : L.tileLayer(
            street
              ? "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              : "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
            {
              attribution:
                "© OpenStreetMap contributors " +
                (street ? "" : "· SRTM · OpenTopoMap CC-BY-SA"),
              maxNativeZoom: 17,
            },
          );
    layer.addTo(m);
    if (layer === scene) align();
  };
  L.polygon(ll(c.boundary), {
    color: "#fff",
    fill: false,
    weight: 2,
    dashArray: "4 6",
    interactive: false,
  }).addTo(m);
  if (pref.base && pref.base !== "Satellite") {
    $("#base").value = pref.base;
    $("#base").onchange({ target: $("#base") });
  }
  const group = L.layerGroup().addTo(m);
  let ring = d.ring.slice(),
    mode = "",
    revision = 0;
  async function draw() {
    const rev = ++revision;
    group.clearLayers();
    $("#finish").hidden = mode !== "poly";
    $("#analyze").disabled = $("#pin").disabled = true;
    $("#measure").textContent = "";
    $("#hint").textContent =
      mode === "rect"
        ? "Click two opposite corners."
        : mode
          ? "Click each vertex, then finish the shape."
          : ring.length
            ? "Drag a vertex to edit the boundary."
            : "Draw inside the satellite footprint.";
    L.polygon(ll(ring), {
      color: "#d2ff67",
      weight: 2,
      fillOpacity: 0.09,
      interactive: false,
    }).addTo(group);
    ll(ring).forEach((pt, i) =>
      L.marker(pt, {
        icon: L.divIcon({ className: "handle" }),
        draggable: true,
      })
        .on("dragend", (e) => {
          const p = e.target.getLatLng();
          ring[i] = [p.lng, p.lat];
          draw();
        })
        .addTo(group),
    );
    if (mode || ring.length < 3) return;
    try {
      let { area: a } = await api("boundary", { key: c.key, ring });
      if (rev !== revision) return;
      draft({ ...d, ring });
      $("#measure").innerHTML = line(num(a) + " km²", num(a * 100) + " ha");
      $("#analyze").disabled = $("#pin").disabled = false;
    } catch (e) {
      if (rev === revision) $("#hint").textContent = e.message;
    }
  }
  for (let k of ["rect", "poly", "clear", "whole"])
    $("#" + k).onclick = () => {
      mode = ["rect", "poly"].includes(k) ? k : "";
      ring = k === "whole" ? c.boundary.slice() : [];
      draw();
    };
  m.on("click", ({ latlng: { lng: x, lat: y } }) => {
    if (!mode) return;
    if (mode === "rect" && ring.length) {
      let [[a, b]] = ring;
      ring = [
        [a, b],
        [x, b],
        [x, y],
        [a, y],
      ];
      mode = "";
    } else ring.push([x, y]);
    draw();
  });
  $("#finish").onclick = () => {
    if (ring.length < 3) return warn("Add at least three points");
    mode = "";
    draw();
  };
  $("#pin").onclick = async () => {
    let name = prompt(
      "Name this boundary",
      editing ? locations[editIndex].name : c.name,
    );
    if (name?.trim()) {
      let place = { ...d, name, km: (await api("boundary", d)).area };
      if (editing) locations[editIndex] = place;
      else locations.unshift(place);
      save("places", locations);
      go("/locations");
    }
  };
  $("#analyze").onclick = () => go("/analysis/new");
  $("form").onsubmit = (e) => {
    e.preventDefault();
    let q = $("#search").value.trim().toLowerCase(),
      p = q.split(",").map(Number);
    let s = Object.values(sites).find((s) =>
      p.length === 2 && p.every(Number.isFinite)
        ? L.latLngBounds(ll(s.boundary)).contains(p)
        : (s.name + s.country + s.key).toLowerCase().includes(q),
    );
    if (!s)
      return warn("Outside the four available scenes. Choose a listed region.");
    draft(fresh(s.key));
    go("/explorer" + (p.length === 2 ? "?point=" + p : ""));
  };
  const point = new URLSearchParams(location.search).get("point");
  if (point) {
    let p = point.split(",").map(Number);
    m.setView(p, 15);
    L.circleMarker(p, { color: "white" }).addTo(m);
  }
  const input = $("input[type=file]");
  $("#import").onclick = () => input.click();
  input.onchange = async () => {
    try {
      const f = input.files[0],
        txt = await f.text();
      let a;
      if (f.name.endsWith(".kml")) {
        let xml = new DOMParser().parseFromString(txt, "application/xml");
        if (xml.querySelectorAll("Polygon coordinates").length !== 1)
          throw Error();
        a = xml
          .querySelector("Polygon coordinates")
          .textContent.trim()
          .split(/\s+/)
          .map((t) => t.split(",").slice(0, 2).map(Number));
      } else {
        let g = JSON.parse(txt);
        g = g.geometry || g;
        if (g.type !== "Polygon" || g.coordinates.length !== 1) throw Error();
        a = g.coordinates[0];
      }
      if (String(a[0]) === String(a.at(-1))) a.pop();
      await api("boundary", { key: c.key, ring: a });
      ring = a;
      mode = "";
      draw();
    } catch {
      warn("Choose one simple WGS84 polygon inside this site.");
    }
  };
  draw();
}

const objectives = [
  "All land cover",
  "Urban expansion",
  "Vegetation",
  "Tree-cover loss",
  "Agricultural change",
  "Water",
  "Bare land",
];
function outline(x) {
  const [se, ne, nw, sw] = sites[x.key].boundary;
  const [a, b] = [ne[0] - nw[0], ne[1] - nw[1]],
    u = sw[0] - nw[0],
    v = sw[1] - nw[1];
  return `<svg viewBox="0 0 512 512"><polygon fill="none" stroke="#d2ff67" stroke-width="2" points="${x.ring
    .map(([lon, lat]) => {
      let m = lon - nw[0],
        n = lat - nw[1];
      return [
        (512 * (m * v - n * u)) / (a * v - b * u),
        (512 * (n * a - m * b)) / (a * v - b * u),
      ];
    })
    .join(" ")}"/></svg>`;
}
const preview = (x) =>
  `<div class="preview"><img src="${sites[x.key].obs.find((o) => o.date === x.b).preview}" alt="Selected scene">${outline(x)}</div>`;
async function setup(step = id === "imagery" ? 1 : 0) {
  const steps = ["Location", "Imagery", "Objective", "Parameters", "Review"];
  const { area: a } = await api("boundary", d);
  heading("New analysis", link("/explorer", "Edit boundary ↗"));
  const obs = c.obs.filter((o) => o.available),
    dates = obs.map((o) => o.date);
  const eligible = obs.filter((o) => o.cloud <= d.cloud);
  const pair = [d.a, d.b].map((t) => eligible.find((o) => o.date === t));
  const ok = d.a < d.b && pair.every(Boolean);
  let info =
    line("Study area", c.name) +
    line("Selected", area(a)) +
    line("Grid", "Sentinel-2 L2A · 20 m");
  const datesUI = `<div class="row">${["a", "b"].map((k, i) => `<label>${i ? "Comparison" : "Baseline"}<select id="${k}">${opts(dates, d[k])}</select></label>`).join("")}</div><div class="row"><button id="latest">Last two</button><button id="widest">Longest available</button></div>`;
  const cloud = `<label>Maximum tile cloud (%)<input id="cloud" type="number" min="0" max="100" value="${d.cloud}"></label>`;
  const options = [
    `<label>Observation site<select id="site">${opts(
      Object.values(sites).map((s) => s.name),
      c.name,
    )}</select></label><p>Use the full footprint or edit your selection in Geo Explorer.</p>`,
    datesUI + cloud,
    `<label>Focus<select id="objective">${opts(objectives, d.objective)}</select></label><p>Sets the focus of your evidence summary. All classes are measured. Dense vegetation and seasonal greening are proxies. Species, crops and land use require field evidence.</p>`,
    cloud +
      `<label>Dense vegetation NDVI threshold<input type="number" step=".01" min=".35" max=".8" id="threshold" value="${d.threshold}"></label><p>${eligible.length} eligible scenes. Shared grid and cloud mask are automatic.</p>`,
    line("Dates", d.a + " → " + d.b) +
      line("Focus", d.objective) +
      line("Cloud ceiling", d.cloud + "%") +
      line("Dense NDVI ≥", d.threshold) +
      line(
        "Scenes in range",
        eligible.filter((o) => o.date >= d.a && o.date <= d.b).length,
      ),
  ];
  main.innerHTML = `<div class="row steps">${steps.map((s, i) => `<button class="${step === i ? "active" : ""}">0${i + 1} &nbsp; ${s}</button>`).join("")}</div><div class="split"><div class="panel"><label>Step 0${step + 1} / 05</label><h2>${steps[step]}</h2>${options[step]}<hr>${info}
 <p>${!ok ? "Select two eligible dates in chronological order." : pair.some((o) => o.usable < 100) ? "Some pixels are masked. Seasonal differences may affect estimates." : ""}</p>
 <div class="row">${step ? '<button id="back">← Back</button>' : ""}<button id="next" class="lime" ${step && !ok ? "disabled" : ""}>${step === 4 ? "Run analysis" : "Continue"} →</button></div></div>
 ${step !== 1 ? preview(d) : `<div class="scenes">${eligible.map((o) => `<div><a href="${o.preview}" target="_blank"><img src="${o.preview}" alt="Preview ${o.date}"></a><b>${o.date} · ${o.id.slice(0, 3)}</b><small>20 m · ${o.cloud.toFixed(2)}% cloud · ${o.usable}% usable</small>${o.usable === Math.max(...eligible.map((t) => t.usable)) ? "<em>Most usable pixels</em>" : ""}</div>`).join("")}</div>`}</div>`;
  all(".steps button").forEach((b, i) => (b.onclick = () => setup(i)));
  for (let k of ["a", "b", "objective", "cloud", "threshold", "site"]) {
    let el = $("#" + k);
    if (el)
      el.onchange = () => {
        if (!el.checkValidity()) {
          el.reportValidity();
          el.value = d[k];
          return;
        }
        draft(
          k === "site"
            ? fresh(Object.keys(sites)[el.selectedIndex])
            : { ...d, [k]: el.type === "number" ? +el.value : el.value },
        );
        setup(step);
      };
  }
  if (step === 1)
    for (let k of ["latest", "widest"])
      $("#" + k).onclick = () => {
        if (eligible.length < 2) return warn("Increase the cloud limit");
        draft({
          ...d,
          a: eligible.at(k === "latest" ? -2 : 0).date,
          b: eligible.at(-1).date,
        });
        setup(1);
      };
  if (step) $("#back").onclick = () => setup(step - 1);
  $("#next").onclick = async (e) => {
    if (step === 4) {
      e.currentTarget.disabled = true;
      try {
        await run(d);
      } catch (error) {
        $("#next").disabled = false;
        warn(error);
      }
    } else if (step === 0) go("/analysis/imagery");
    else setup(step + 1);
  };
}
async function processing() {
  heading("Processing");
  const j = await api("jobs/" + id),
    x = j.config;
  if (j.status === "done") return location.replace("/analysis/" + id);
  main.innerHTML = `<div class="split">${preview(x)}<div class="panel"><label>${x.a} → ${x.b} · ${esc(x.objective)}</label><h2>${sites[x.key].name}</h2><progress max="10" value="${j.stage}"></progress>${stages.map((s, i) => line(s, i < j.stage ? "✓" : i === j.stage ? j.status : "·")).join("")}<p>${esc(j.error || "")}</p><button id="stop">${j.status === "running" ? "Cancel" : "Edit and retry"}</button></div></div>`;
  $("#stop").onclick = async () => {
    if (j.status === "running") await api("jobs/" + id, null, "DELETE");
    else {
      draft(x);
      go("/analysis/new");
    }
  };
  if (j.status === "running") setTimeout(processing, 320);
}
function archive() {
  const hist = page === "history";
  heading(
    hist ? "Analysis history" : "Saved places",
    link("/explorer", "Geo Explorer ↗", "lime"),
  );
  main.innerHTML = hist
    ? `<div class="row"><input placeholder="Search name or date" aria-label="Search history"><select aria-label="Focus">${opts(["Every focus", ...objectives])}</select></div><div id="records"></div>`
    : locations
        .map(
          (p, i) =>
            `<article data-index="${i}"><div class="record"><div class="mini">${preview(p)}</div><span>${esc(p.name)}<small>${sites[p.key].name} · ${p.km ? area(p.km) : p.ring.length + " vertices"} · Last run ${results.find((r) => r.config.key === p.key && JSON.stringify(r.config.ring) === JSON.stringify(p.ring))?.created.slice(0, 10) || "—"}</small></span></div><div class="row"><button>Open</button><button>Compare</button><button>Rename</button><button>Delete</button></div></article>`,
        )
        .join("") || "<p>Draw and save a study boundary in Geo Explorer.</p>";
  if (hist) {
    let filter = () =>
      ($("#records").innerHTML = rows(
        results.filter(
          (r) =>
            (
              r.name +
              sites[r.config.key].name +
              r.config.a +
              r.config.b +
              r.created
            )
              .toLowerCase()
              .includes($("input").value.toLowerCase()) &&
            (!$("select").selectedIndex ||
              r.config.objective === $("select").value),
        ),
      ));
    $("input").oninput = $("select").onchange = filter;
    filter();
  }
  main.onclick = async (e) => {
    if (e.target.tagName !== "BUTTON") return;
    const { index, id: key } = e.target.closest("article").dataset,
      x = hist ? results.find((r) => r.id === key) : locations[index],
      url = "results/" + key;
    switch (e.target.textContent) {
      case "Compare":
        draft(x);
        return go("/analysis/new");
      case "Open":
        draft(x);
        return go("/explorer?edit=" + index);
      case "Duplicate":
        draft(x.config);
        return go("/analysis/new");
      case "Run again":
        return run(x.config);
      case "Rename": {
        let name = prompt("Study name", x.name);
        if (!name?.trim()) return;
        if (hist) await api(url, { name }, "PATCH");
        else x.name = name;
        break;
      }
      case "Delete":
        if (!confirm("Permanently delete " + x.name + "?")) return;
        if (hist) await api(url, null, "DELETE");
        else locations.splice(index, 1);
    }
    save("places", locations);
    location.reload();
  };
}

async function study() {
  const r = await api("results/" + id),
    x = r.config,
    F = r.frames,
    A = F[0],
    B = F.at(-1),
    url = "/api/results/" + id + "/",
    path = "/analysis/" + id;
  const tabs = {
    "": "Overview",
    compare: "Compare",
    classification: "Land cover",
    changes: "Changes",
    impact: "Impact",
    timeline: "Timeline",
    insights: "Insights",
    report: "Report",
  };
  const ar = (n) => area(n * r.pixel),
    names = r.classes,
    colors = r.colors;
  heading(esc(r.name), link(path + "/report", "Report ↗", "lime"));
  main.innerHTML = `<label>Sentinel-2 &nbsp; / &nbsp; ${A.date} → ${B.date} &nbsp; / &nbsp; 20 m · EPSG ${r.projection}</label><div class="row steps">${Object.entries(
    tabs,
  )
    .map(([k, t]) =>
      link(path + (k ? "/" + k : ""), t, k === tab ? "active" : ""),
    )
    .join("")}</div><div id="body"></div>`;
  const body = $("#body"),
    dot = (i) => `<i style="background:${colors[i]}"></i>`;
  const metrics = `<div class="tiles metrics">${[
    ["Valid area", ar(r.valid)],
    ["Resolved pairs", ar(r.known)],
    ["Changed", ar(r.changed)],
    [
      "Changed / stable",
      pct(r.changed, r.known) + " / " + pct(r.known - r.changed, r.known),
    ],
  ]
    .map(([t, v]) => `<div><small>${t}</small>${v}</div>`)
    .join("")}</div>`;
  const validation = r.validation;
  const quality = `${pct(r.valid, r.inside)} of boundary pixels passed both masks. ${ar(r.valid - r.known)} unresolved in at least one image. Percentages use resolved pairs only. Soil, seasonal crops and haze can resemble land conversion. No independent validation or confidence scores for these scenes.`;
  const balance = names
    .slice(0, 5)
    .map((name, i) => ({
      name,
      gain: r.transitions
        .filter((t) => t.code % 6 === i)
        .reduce((a, t) => a + t.count, 0),
      loss: r.transitions
        .filter((t) => Math.floor(t.code / 6) === i)
        .reduce((a, t) => a + t.count, 0),
    }));
  const table = `<h2>Gross change</h2>${line("Land cover", "Gain / loss")}${balance.map((b, i) => line(dot(i) + b.name, ar(b.gain) + " / " + ar(b.loss))).join("")}`;
  const dominant = r.transitions[0],
    summary = dominant
      ? `The largest shift was ${dominant.name.toLowerCase()}, covering ${ar(dominant.count)} (${pct(dominant.count, r.changed)} of detected change).`
      : "No resolved transitions were detected.";
  const indices = ["NDVI", "NDWI", "NDBI"];
  const trends = indices
    .map((t, i) => line(t, A.indices[i] + " → " + B.indices[i]))
    .join("");
  const impact = `<h2>Environmental signals</h2>${trends}<p>${B.indices[0] < A.indices[0] ? "Lower average greenness may reflect vegetation stress or harvest." : "Stable or higher average greenness can reflect seasonal growth."} ${balance[4].gain > balance[4].loss ? "The built-like class expanded. Check for exposed soil before inferring increased runoff." : ""} ${balance[0].loss > balance[0].gain ? "Less mapped water warrants checking seasonal levels." : ""} These are possible explanations. Temperature, biodiversity and runoff were not measured.</p>`;
  const chart = (values, total) =>
    values
      .map(
        (n, i) =>
          `<details><summary>${dot(i)}${names[i]} <b>${ar(n)}</b><div class="bar"><div style="width:${total ? (n / total) * 100 : 0}%;background:${colors[i]}"></div></div></summary>${n} pixels · ${pct(n, total)} of valid area</details>`,
      )
      .join("");
  const evidence = `<p>${quality}</p>${validation ? `<h3>Shoreline sample · water loss</h3>${line("Intersection over union", pct(validation.hits, validation.union))}${line("Correct samples", validation.correct + " / " + validation.n)}<p>Development check used to revise the water rule. Approximate visual reference from the same RGB scenes along seven transects. Only resolved sample points inside this study count. This check cannot establish accuracy elsewhere.</p>` : ""}<details><summary>Source observations</summary>${r.obs.map((o) => line(o.id, o.cloud.toFixed(2) + "% cloud")).join("")}</details>`;
  if (!tab) {
    body.innerHTML =
      metrics +
      `<div class="split"><div><a class="pair" href="${path}/compare">${[A, B].map((f) => `<figure><img src="${f.preview}" alt="Satellite scene"><figcaption>${f.date} ↗</figcaption></figure>`).join("")}</a><h2>${sites[x.key].name} · ${area(r.area)}</h2><p>${summary}</p>${impact}${evidence}</div><div class="panel"><label>Cover distribution</label><select aria-label="Observation">${opts([A.date, B.date], B.date)}</select><div id="bars"></div>${table}</div></div>`;
    const show = () => {
      let f = $("#body select").selectedIndex ? B : A;
      $("#bars").innerHTML = chart(f.classes, f.count);
    };
    $("#body select").onchange = show;
    show();
    return;
  }
  if (tab === "report") {
    body.innerHTML = `<div class="split"><div class="paper"><label>GeoShift &nbsp; / &nbsp; ${id}</label><h2>${esc(r.name)}</h2>${preview(x)}<p>${summary}</p></div><div class="panel"><h2>Field report</h2>${["maps", "metrics", "methods"].map((t) => `<label class="line"><input type="checkbox" ${pref.pdf !== "Metrics only" || t === "metrics" ? "checked" : ""} value="${t}">Include ${t}</label>`).join("")}<p>Study extent, headline estimates and limitations are always included.</p><a id="pdf" class="btn lime">Download PDF ↓</a><h2>Research files</h2><div class="row">${["matrix.csv", "area.geojson", "transitions.tif", "changes.png"].map((t) => `<a class="btn" download href="${url + t}">${t} ↓</a>`).join("")}</div>${evidence}</div></div>`;
    const update = () =>
      ($("#pdf").href =
        url +
        "report.pdf?sections=" +
        all("input:checked")
          .map((i) => i.value)
          .join(","));
    body.onchange = update;
    update();
    return;
  }
  if (tab === "insights") {
    const worst = balance.slice().sort((a, b) => b.loss - a.loss)[0];
    const loss = r.transitions
      .filter(
        (t) =>
          [1, 2].includes(Math.floor(t.code / 6)) &&
          ![1, 2].includes(t.code % 6),
      )
      .reduce((a, t) => a + t.count, 0);
    const answers = {
      "What changed?": summary,
      "Largest loss": worst.loss
        ? worst.name + " lost " + ar(worst.loss) + " to other resolved classes."
        : "No resolved losses.",
      "Built-up gain":
        ar(balance[4].gain) +
        " entered the built-like class. Verify with finer imagery.",
      "Where did vegetation decline?":
        ar(loss) +
        " shifted out of vegetation. In Changes, isolate transitions from dense or other vegetation and click the patches for coordinates.",
      "Environmental effects": impact,
      "How reliable?": quality,
    };
    const focus = [null, 4, 2, 1, 2, 0, 3][objectives.indexOf(x.objective)];
    body.innerHTML = `<div class="split"><div class="panel"><label>Rule-based analysis · ${esc(x.objective)}</label><h2>${summary}</h2>${focus != null ? line(names[focus] + " gained", ar(balance[focus].gain)) : ""}${impact}${evidence}</div><div><h2>Ask this study</h2><p>Choose a question to inspect the measured evidence.</p><div class="row">${Object.keys(
      answers,
    )
      .map((t) => `<button>${t}</button>`)
      .join(
        "",
      )}</div><div id="answer" aria-live="polite"></div>${link(path + "/changes", "Inspect patches ↗")}</div></div>`;
    all("#body button").forEach(
      (b) =>
        (b.onclick = () =>
          ($("#answer").innerHTML = `<p>${answers[b.textContent]}</p>`)),
    );
    return;
  }
  const change = tab === "changes",
    cover = tab === "classification",
    compare = tab === "compare",
    time = tab === "timeline",
    env = tab === "impact";
  const matrix = `<h2>Transitions in pixels</h2><p>Rows show original cover. Columns show final cover.</p><div class="scroll"><table><tr><th>From ↓ / To →</th>${names.map((n) => "<th>" + n + "</th>").join("")}</tr>${r.matrix.map((row, i) => `<tr><th>${names[i]}</th>${row.map((n) => `<td title="${ar(n)}" style="background:rgba(168,216,78,${Math.sqrt(n / r.valid)})">${n}</td>`).join("")}</tr>`).join("")}</table></div>`;
  const checklist = (key, items) =>
    items
      .map(
        (t, i) =>
          `<label class="line"><input type="checkbox" checked class="${key}" value="${t.code ?? i}"><span>${dot(t.code != null ? t.code % 6 : i)}${t.name}</span><b>${ar(t.count)}</b></label>`,
      )
      .join("");
  body.innerHTML =
    (change ? metrics : "") +
    `<div class="split viewer"><div><div class="stage"><div class="surface"><div class="frame"><img id="early" src="${A.preview}" alt="Baseline"><img id="late" alt="Observation"><canvas width="512" height="512"></canvas>${outline(x)}</div></div>
 <div class="float"><button id="minus">−</button><button id="plus">＋</button><button id="screen">⛶</button></div><span class="stamp"></span>
 ${compare ? '<input id="swipe" aria-label="Comparison divider" type="range" value="50">' : ""}</div><p id="inspect">Select a pixel to inspect its endpoint classes. Drag to pan when zoomed.</p></div>
 <div class="panel"><label>${tabs[tab]} / ${sites[x.key].name}</label>
 ${compare ? `<select id="mode" aria-label="Comparison mode">${opts(["Swipe", "Side by side", "Before", "After", "Blend"])}</select>${line(A.date, B.date)}<label><input type="checkbox" id="overlay"> Show changes</label>` : ""}
 ${
   cover || env || time
     ? `<select aria-label="Date" id="date">${opts(
         (time ? F : [A, B]).map((f) => f.date),
         B.date,
       )}</select>`
     : ""
 }
 ${!time ? '<label>Layer opacity<input type="range" id="alpha" value="78"></label>' : ""}
 ${change ? `<label><input id="stable" type="checkbox"> Include stable pixels in gray</label><h2>Transitions</h2><button id="toggle">Toggle all</button>${checklist("filter", r.transitions)}` : ""}
 ${cover ? '<div id="classes"></div><a download class="btn" id="png">Class map ↓</a>' : ""}
 ${env ? `<select aria-label="Index" id="index">${opts(indices)}</select><div class="ramp"></div><small>Low to high · breaks −0.2 / 0 / 0.2 / 0.4 / 0.6</small>${impact}` : ""}
 ${time ? `<input type="range" min="0" max="${F.length - 1}" value="${F.length - 1}" id="tick" aria-label="Frame"><div class="row"><button id="play">Play</button><select id="speed" aria-label="Speed">${opts(["1×", "2×", "4×"])}</select></div><p>Only available observations passing the cloud filter. Gaps are not interpolated. Coverage may vary.</p><select id="trend" aria-label="Cover trend">${opts(names)}</select><div id="graph"></div>` : ""}
 ${
   compare
     ? "<p>Overlay colors indicate the destination class.</p>" +
       names
         .slice(0, 5)
         .map((n, i) => dot(i) + n + " ")
         .join("")
     : ""
 }
 </div></div>${change ? matrix : ""}${!time ? table : ""}${evidence}`;
  const canvas = $("canvas"),
    ctx = canvas.getContext("2d"),
    frame = $(".frame"),
    surface = $(".surface");
  let second;
  if (compare) {
    second = frame.cloneNode(true);
    second.removeAttribute("id");
    second.querySelector("#early").remove();
    second.querySelector("#late").removeAttribute("id");
    second.querySelector("img").src = B.preview;
    second.hidden = true;
    surface.append(second);
  }
  let tex = new Image();
  tex.src = url + "codes.png";
  await tex.decode();
  ctx.drawImage(tex, 0, 0);
  const codes = ctx.getImageData(0, 0, 512, 512).data,
    code = (i) => codes[i * 4] - 1;
  const palette = colors.map((h) =>
    h
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16)),
  );
  let f = B,
    epoch = 0,
    zoom = 1,
    dx = 0,
    dy = 0,
    start,
    moved;
  async function render() {
    const e = ++epoch,
      ix = F.indexOf(f),
      mode = $("#mode")?.value,
      alpha = Number($("#alpha")?.value) / 100;
    $("#late").src = f.preview;
    $(".stamp").textContent = compare ? A.date + "   /   " + B.date : f.date;
    surface.classList.toggle("dual", mode === "Side by side");
    if (second) {
      second.hidden = mode !== "Side by side";
      $("#late").hidden = !second.hidden;
      second.querySelector("canvas").style.opacity = alpha;
      second.querySelector("canvas").hidden = !$("#overlay").checked;
    }
    if (compare) {
      $("#swipe").hidden = mode !== "Swipe";
      frame.style.setProperty("--divider", $("#swipe").value + "%");
      frame.classList.toggle("swiping", mode === "Swipe");
      $("#late").style.clipPath =
        mode === "Swipe"
          ? `inset(0 0 0 ${50 + ($("#swipe").value - 50) / zoom - (dx / zoom / frame.offsetWidth) * 100}%)`
          : "none";
      $("#late").style.opacity =
        mode === "Before" ? 0 : mode === "Blend" ? alpha : 1;
    }
    canvas.style.opacity = alpha;
    ctx.clearRect(0, 0, 512, 512);
    if (time) {
      let k = $("#trend").selectedIndex;
      $("#graph").innerHTML = F.map(
        (g) =>
          `<div class="${g === f ? "current" : ""}">${line(g.date, g.count ? ar(g.classes[k]) : "No coverage")}<div class="bar"><div style="background:${colors[k]};width:${(100 * g.classes[k]) / r.inside}%"></div></div></div>`,
      ).join("");
      return;
    }
    if (env) {
      let im = new Image();
      im.src = url + $("#index").value.toLowerCase() + ix + ".png";
      await im.decode();
      if (epoch === e) ctx.drawImage(im, 0, 0);
      return;
    }
    if (compare && !$("#overlay").checked) return;
    let selected = new Set(all(".filter:checked").map((el) => +el.value)),
      stable = $("#stable")?.checked;
    const out = ctx.createImageData(512, 512);
    for (let i = 0; i < 262144; i++) {
      let k = code(i),
        a = Math.floor(k / 6),
        b = k % 6,
        z = ix ? b : a;
      if (k < 0) continue;
      if (cover) {
        if (!selected.has(z)) continue;
      } else if (
        a === 5 ||
        b === 5 ||
        (a === b && !stable) ||
        (a !== b && change && !selected.has(k))
      )
        continue;
      const color = palette[cover ? z : a === b ? 5 : b];
      out.data.set(color, i * 4);
      out.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    if (second)
      second.querySelector("canvas").getContext("2d").putImageData(out, 0, 0);
  }
  function date() {
    if ($("#date")) f = F.find((t) => t.date === $("#date").value);
    if (cover) {
      $("#classes").innerHTML = checklist(
        "filter",
        names.map((name, i) => ({ name, count: f.classes[i] })),
      );
      $("#png").href = url + "class" + F.indexOf(f) + ".png";
    }
    if (time) $("#tick").value = F.indexOf(f);
    render();
  }
  body.oninput = (ev) => {
    if (ev.target.id === "mode") {
      zoom = 1;
      dx = dy = 0;
      place();
    }
    if (ev.target.id === "date") return date();
    if (ev.target.id === "tick") {
      $("#date").selectedIndex = +ev.target.value;
      return date();
    }
    render();
  };
  if (change)
    $("#toggle").onclick = () => {
      let value = !$(".filter:checked");
      all(".filter").forEach((el) => (el.checked = value));
      render();
    };
  if (time) {
    let timer;
    $("#play").onclick = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        $("#play").textContent = "Play";
        return;
      }
      $("#play").textContent = "Pause";
      function advance() {
        $("#date").selectedIndex = (F.indexOf(f) + 1) % F.length;
        date();
        timer = setTimeout(advance, 1600 / parseInt($("#speed").value));
      }
      advance();
    };
  }
  date();

  const place = () => {
    let max = (frame.offsetWidth * (zoom - 1)) / 2;
    dx = Math.min(max, Math.max(-max, dx));
    dy = Math.min(max, Math.max(-max, dy));
    surface.style.setProperty(
      "--move",
      `translate(${dx}px,${dy}px) scale(${zoom})`,
    );
    if (compare) render();
  };
  $("#plus").onclick = () => {
    zoom = Math.min(8, zoom * 2);
    place();
  };
  $("#minus").onclick = () => {
    zoom = Math.max(1, zoom / 2);
    place();
  };
  $("#screen").onclick = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : $(".stage").requestFullscreen();
  surface.onpointerdown = (e) => {
    surface.setPointerCapture(e.pointerId);
    start = [e.clientX - dx, e.clientY - dy];
    moved = false;
  };
  surface.onpointermove = (e) => {
    if (!start || zoom === 1) return;
    dx = e.clientX - start[0];
    dy = e.clientY - start[1];
    moved = true;
    place();
  };
  surface.onpointerup = surface.onpointercancel = () => (start = null);
  surface.onclick = (e) => {
    if (moved) return;
    let rect = surface.getBoundingClientRect(),
      w = frame.offsetWidth,
      h = frame.offsetHeight;
    const u = (((e.clientX - rect.left) % w) - w / 2 - dx) / zoom / w + 0.5,
      v =
        (e.clientY - rect.top - (rect.height - h) / 2 - h / 2 - dy) / zoom / h +
        0.5;
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return;
    const i = Math.floor(v * 512) * 512 + Math.floor(u * 512),
      k = code(i),
      a = Math.floor(k / 6),
      b = k % 6;
    const [, ne, nw, sw] = sites[x.key].boundary,
      loc = nw
        .map((val, j) =>
          (val + u * (ne[j] - val) + v * (sw[j] - val)).toFixed(5),
        )
        .reverse()
        .join(", ");
    let text =
      k < 0 ? "Outside selection or masked" : names[a] + " → " + names[b];
    if (change && k >= 0 && a !== b && a !== 5 && b !== 5) {
      const seen = new Set([i]);
      for (const j of seen)
        for (const n of [j - 512, j + 512, j - 1, j + 1])
          if (Math.abs((j % 512) - (n % 512)) <= 1 && code(n) === k)
            seen.add(n);
      text += " · connected patch " + ar(seen.size);
      render();
      ctx.fillStyle = "#ffff63";
      for (let j of seen) ctx.fillRect(j % 512, Math.floor(j / 512), 1, 1);
    }
    $("#inspect").textContent = "≈ " + loc + " · " + text;
  };
}

async function init() {
  ({ sites, stages } = await api("catalog"));
  draft(read("draft", null) || fresh("dubai"));
  if (["dashboard", "history", "locations"].includes(page))
    results = await api("results");
  if (["dashboard", "explorer"].includes(page)) return mapView();
  if (["history", "locations"].includes(page)) return archive();
  if (page === "analysis") {
    if (["new", "imagery"].includes(id)) return setup();
    if (tab === "processing") return processing();
    return study();
  }
  if (page === "settings") {
    heading("Settings");
    main.innerHTML = `<form class="panel"><label>Display name<input maxlength="32" name="name" value="${esc(pref.name || "")}"></label><label>Area unit<select name="unit">${opts(["km²", "ha"], pref.unit)}</select></label><label>Default basemap<select name="base">${opts(["Satellite", "Street", "Terrain"], pref.base)}</select></label><label>Default PDF<select name="pdf">${opts(["Complete", "Metrics only"], pref.pdf)}</select></label><p>Local Sentinel-2 L2A archive · ${
      Object.values(sites)
        .flatMap((s) => s.obs)
        .filter((o) => o.available).length
    } scenes available</p><label>Cloud ceiling for new regions (%)<input type="number" min="0" max="100" required name="cloud" value="${pref.cloud ?? 100}"></label><button class="lime">Save preferences</button><p>Preferences and boundaries live in this browser. Analysis results are stored on the local server.</p></form>`;
    $("form").onsubmit = (e) => {
      e.preventDefault();
      save("prefs", Object.fromEntries(new FormData(e.target)));
      go("/dashboard");
    };
    return;
  }
  heading(
    page === "about" ? "About GeoShift" : "How it works",
    link("/dashboard", "Open atlas ↗", "lime"),
  );
  main.innerHTML = `<div class="split"><div class="panel"><label>GeoShift / Field guide</label><h2>${page === "about" ? "Reading a changing landscape" : "From reflectance to area"}</h2>
 <p>GeoShift helps researchers and local authorities locate changes worth investigating. Explore the Dubai coast, the Aral Sea, Rondônia and Wadi As-Sirhan across four acquisitions each.</p>
 <p>Select a boundary, choose two dates and compare the same ground. Planners can review construction, NGOs can flag potential clearing and agricultural analysts can track greenness. The local Python pipeline uses Rasterio and NumPy. Export a PDF with evidence and a GeoTIFF for further GIS review.</p><h3>01 &nbsp; Match observations</h3><p>We use modified Copernicus Sentinel-2 L2A data from Earth Search. Each pair shares a 20 m UTM grid. Only scene classes 4, 5 and 6 with positive bands on both dates contribute.</p>
 <h3>02 &nbsp; Interpret the spectrum</h3><p>NDVI compares near infrared to red, NDWI compares green to near infrared and NDBI compares shortwave to near infrared. Each index divides the difference by the sum. Thresholds assign cover proxies.</p>
 <h3>03 &nbsp; Check the change</h3><p>Each resolved transition contributes 400 m². Examine the original scenes for seasonal differences, mixed pixels and cloud edges. Verify suspected clearing or construction with independent imagery.</p>
 <div class="row">${link("/", "Homepage") + link("/ANALYSIS.md", "NASA validation notes") + link("https://registry.opendata.aws/sentinel-2-l2a-cogs/", "Data source ↗")}</div></div>${preview(d)}</div>`;
}
init().catch((e) => {
  main.innerHTML = `<h2>Unable to open this view</h2><p>${esc(e.message)}</p>${link("/dashboard", "Return to dashboard")}`;
});
