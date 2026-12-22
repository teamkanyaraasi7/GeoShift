"""GeoShift single-user spectral workbench. Coordinates in the API are WGS84."""

import json, time, uuid, threading, io, csv, math, shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from datetime import datetime, timezone
import numpy as np
from PIL import Image
from shapely.geometry import Polygon, mapping, shape, box
from shapely.ops import transform
from pyproj import Transformer
from rasterio.transform import from_origin
from rasterio.features import geometry_mask, shapes
import rasterio
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, Response, JSONResponse
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit

BASE = Path(__file__).resolve().parent
ROOT = BASE / ".runtime"
ROOT.mkdir(exist_ok=True)
CAT = {}
N = 512
AREA = 0.0004
LABELS = [
    "Water",
    "Dense vegetation",
    "Other vegetation",
    "Bare / sparse",
    "Built-like",
    "Unresolved",
]
COLORS = ["#398dd1", "#176048", "#abee6c", "#efca88", "#d27251", "#939990"]
STAGES = [
    "Load observations",
    "Check boundary",
    "Mask invalid pixels",
    "Verify shared UTM grid",
    "Compute indices",
    "Classify land cover",
    "Compare dates",
    "Measure transitions",
    "Assess indicators",
    "Write report data",
]
executor = ThreadPoolExecutor(2)
jobs = {}
api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


def datafile(key, o):
    return BASE / "observations" / key / (o["date"] + ".npz")


def transform_for(o):
    return from_origin(o["x"], o["y"], 20, 20)


def convert(o, inverse=False):
    crs = (4326, o["epsg"])
    return Transformer.from_crs(
        *(crs[::-1] if inverse else crs), always_xy=True
    ).transform


def bounds(o):
    return box(o["x"], o["y"] - 10240, o["x"] + 10240, o["y"])


def good(a):
    return np.isin(a[0], [4, 5, 6]) & (a[1:] > 0).all(axis=0)


def image(a):
    return Image.fromarray(
        np.uint8(
            255
            * np.clip(a[[3, 2, 1]].transpose(1, 2, 0).astype(float) / 4100, 0, 1)
            ** 0.74
        )
    )


def catalog():
    for f in sorted((BASE / "observations").glob("*/catalog.json")):
        c = json.loads(f.read_text())
        key = f.parent.name
        for o in c["obs"]:
            path = datafile(key, o)
            o["available"] = path.exists()
            if not o["available"]:
                continue
            a = np.load(path)["data"]
            o["usable"] = round(100 * float(good(a).mean()), 2)
            preview = ROOT / (key + o["date"] + ".jpg")
            image(a).save(preview, quality=95)
            o["preview"] = "/api/preview/" + preview.name
        o = c["obs"][0]
        c["boundary"] = mapping(transform(convert(o, True), bounds(o)))["coordinates"][
            0
        ][:-1]
        c["key"] = key
        CAT[key] = c


def geometry(key, ring):
    o = CAT[key]["obs"][0]
    if not isinstance(ring, list) or not 3 <= len(ring) <= 500:
        raise ValueError("Select a polygon with 3–500 vertices.")
    if any(
        len(pt) != 2
        or not all(isinstance(v, (int, float)) and math.isfinite(v) for v in pt)
        or abs(pt[0]) > 180
        or abs(pt[1]) > 85
        for pt in ring
    ):
        raise ValueError("Use valid longitude and latitude pairs.")
    area = transform(convert(o), Polygon(ring))
    if not area.is_valid or area.area < 1600:
        raise ValueError("Use a simple polygon covering at least 1,600 m².")
    if not bounds(o).buffer(0.1).covers(area):
        raise ValueError(
            "Boundary crosses the available satellite footprint. Draw inside it or choose another region."
        )
    return area


def ratios(a, o):
    _, blue, green, red, nir, swir = a.astype("float32") / 10000
    off = o["offset"]

    def ratio(u, v):
        return np.clip((u - v) / np.maximum(u + v + 2 * off, 0.0001), -1, 1)

    return ratio(nir, red), ratio(green, nir), ratio(swir, nir)


def classify(a, idx, t):
    vi, wi, bi = idx
    return np.select(
        [
            ((wi > 0.15) | ((a[0] == 6) & (wi > 0))) & (a[5] < 1200),
            vi >= t,
            vi >= 0.25,
            (bi > 0.08) & (vi < 0.2) & (a[3] < 2300),
            (a[0] == 5) | ((a[0] == 6) & (a[5] >= 1200)),
        ],
        [0, 1, 2, 4, 3],
        default=5,
    ).astype("uint8")


def writepng(path, a, palette, mask):
    rgba = np.zeros((N, N, 4), dtype=np.uint8)
    for i, col in enumerate(palette):
        if col:
            rgba[(a == i) & mask] = [*bytes.fromhex(col[1:]), 255]
    Image.fromarray(rgba).save(path)


def now():
    return datetime.now(timezone.utc).isoformat()


def save(folder, r):
    temp = folder / "tmp.json"
    temp.write_text(json.dumps(r), encoding="utf8")
    temp.replace(folder / "result.json")


# Approximate first dry column on seven RGB transects, marked before scoring.
ARAL_SHORES = [
    (30, 284, 270),
    (100, 280, 263),
    (180, 285, 264),
    (260, 278, 266),
    (330, 264, 247),
    (410, 259, 237),
    (480, 280, 250),
]


def validate(config, known, layers):
    if (config["key"], config["a"], config["b"]) != (
        "aral",
        "2019-08-23",
        "2026-07-19",
    ):
        return None
    hits = union = n = correct = 0
    for y, old, new in ARAL_SHORES:
        for x in range(220, 310, 3):
            if not known[y, x]:
                continue
            reference = new <= x < old
            predicted = bool(layers[0][y, x] == 0 and layers[-1][y, x] != 0)
            hits += int(predicted and reference)
            union += int(predicted or reference)
            correct += int(predicted == reference)
            n += 1
    return dict(n=n, correct=correct, hits=hits, union=union) if n else None


def compute(jid, config):
    j = jobs[jid]
    folder = ROOT / jid
    folder.mkdir(exist_ok=True)

    def stage(n):
        if j.get("cancel"):
            raise InterruptedError()
        j.update(stage=n)

    try:
        stage(0)
        key = config["key"]
        c = CAT[key]
        obs = [
            o
            for o in c["obs"]
            if config["a"] <= o["date"] <= config["b"]
            and o["available"]
            and o["cloud"] <= config["cloud"]
        ]
        if (
            len(obs) < 2
            or obs[0]["date"] != config["a"]
            or obs[-1]["date"] != config["b"]
        ):
            raise ValueError("Dates unavailable or excluded by cloud limit.")
        t = float(config["threshold"])
        if not 0.35 <= t <= 0.8:
            raise ValueError("Dense vegetation threshold must be 0.35–0.80.")
        arrays = [np.load(datafile(key, o))["data"] for o in obs]
        stage(1)
        ref = obs[0]
        region = geometry(key, config["ring"])
        grid = transform_for(ref)
        inside = geometry_mask([mapping(region)], (N, N), grid, invert=True)
        stage(2)
        eligible = [inside & good(a) for a in arrays]
        valid = eligible[0] & eligible[-1]
        if valid.sum() < 4:
            raise ValueError(
                "Fewer than four common valid pixels. Enlarge the area or select different dates."
            )
        stage(3)
        if any(
            o["epsg"] != ref["epsg"] or transform_for(o) != grid or a.shape != (6, N, N)
            for o, a in zip(obs, arrays)
        ):
            raise ValueError("Observation grids differ. Rebuild the catalog.")
        stage(4)
        indices = [ratios(a, o) for o, a in zip(obs, arrays)]
        stage(5)
        layers = [classify(a, idx, t) for a, idx in zip(arrays, indices)]
        stage(6)
        codes = layers[0] * 6 + layers[-1]
        known = valid & (layers[0] != 5) & (layers[-1] != 5)
        change = known & (layers[0] != layers[-1])
        stage(7)
        matrix = np.bincount(codes[valid], minlength=36).reshape(6, 6)
        transitions = [
            dict(
                code=int(i * 6 + k),
                name=LABELS[i] + " → " + LABELS[k],
                count=int(matrix[i, k]),
                color=COLORS[k],
            )
            for i, k in zip(*np.nonzero(matrix))
            if i != k and 5 not in (i, k)
        ]
        transitions.sort(key=lambda x: -x["count"])
        stage(8)
        frames = []
        for ix, (o, layer, idx, mask) in enumerate(zip(obs, layers, indices, eligible)):
            # Common endpoints for matrix. Intermediate frames may have additional gaps.
            ok = mask & valid
            frames.append(
                dict(
                    date=o["date"],
                    preview=o["preview"],
                    count=int(ok.sum()),
                    classes=np.bincount(layer[ok], minlength=6).tolist(),
                    indices=[
                        round(float(v[ok].mean()), 4) if ok.any() else None for v in idx
                    ],
                )
            )
            writepng(folder / f"class{ix}.png", layer, COLORS, ok)
            for name, v in zip(["ndvi", "ndwi", "ndbi"], idx):
                writepng(
                    folder / f"{name}{ix}.png",
                    np.digitize(v, [-0.2, 0, 0.2, 0.4, 0.6]),
                    ["#583f58", "#a58373", "#dad2ad", "#bdd880", "#60a457", "#114832"],
                    ok,
                )
        stage(9)
        palette = [
            COLORS[i % 6] if i % 6 != i // 6 and 5 not in (i % 6, i // 6) else None
            for i in range(36)
        ]
        writepng(folder / "changes.png", codes, palette, valid)
        # Index texture for client-side inspection. Zero denotes excluded pixels.
        Image.fromarray(np.uint8(np.where(valid, codes + 1, 0))).save(
            folder / "codes.png"
        )
        with rasterio.open(
            folder / "transitions.tif",
            "w",
            driver="GTiff",
            height=N,
            width=N,
            count=1,
            dtype="uint8",
            crs=ref["epsg"],
            transform=grid,
            nodata=0,
            compress="deflate",
        ) as ds:
            ds.write(np.uint8(np.where(valid, codes + 1, 0)), 1)
            ds.update_tags(
                formula="1 + 6 * source + destination", classes=json.dumps(LABELS)
            )
        r = dict(
            validation=validate(config, known, layers),
            id=jid,
            name=c["name"],
            created=now(),
            config=config,
            obs=obs,
            frames=frames,
            matrix=matrix.tolist(),
            transitions=transitions,
            classes=LABELS,
            colors=COLORS,
            area=region.area / 1e6,
            inside=int(inside.sum()),
            valid=int(valid.sum()),
            known=int(known.sum()),
            changed=int(change.sum()),
            pixel=AREA,
            projection=ref["epsg"],
            version="S2-1.1",
        )
        stage(9)
        save(folder, r)
        j.update(status="done", stage=10)
    except Exception as exc:
        j.update(
            status="cancelled" if isinstance(exc, InterruptedError) else "failed",
            error=str(exc) or "Processing cancelled.",
        )
        shutil.rmtree(folder, ignore_errors=True)


@api.middleware("http")
async def local(request: Request, call_next):
    if request.method != "GET":
        if request.headers.get("origin") not in (
            None,
            "http://" + request.headers.get("host", ""),
        ):
            return Response(status_code=403)
        if int(request.headers.get("content-length", 0)) > 200000:
            return Response(status_code=413)
    return await call_next(request)


@api.get("/api/catalog")
def listing():
    return dict(sites=CAT, stages=STAGES)


@api.get("/api/preview/{name}")
def preview(name: str):
    if name not in [
        o.get("preview", "").split("/")[-1] for c in CAT.values() for o in c["obs"]
    ]:
        raise HTTPException(404)
    return FileResponse(ROOT / name)


@api.post("/api/boundary")
def check(data: dict):
    try:
        return dict(area=geometry(data["key"], data["ring"]).area / 1e6)
    except Exception as e:
        raise HTTPException(422, str(e))


@api.post("/api/jobs")
def launch(data: dict):
    if not isinstance(data.get("cloud"), (float, int)) or not 0 <= data["cloud"] <= 100:
        raise HTTPException(422, "Choose a cloud ceiling between 0 and 100.")
    jid = uuid.uuid4().hex[:12]
    jobs[jid] = dict(status="running", stage=0, config=data)
    executor.submit(compute, jid, data)
    return dict(id=jid)


def result(jid):
    if len(jid) != 12 or not all(x in "0123456789abcdef" for x in jid):
        raise HTTPException(404, "Unknown study")
    p = ROOT / jid / "result.json"
    if not p.exists():
        raise HTTPException(404, "No saved result for this ID.")
    return json.loads(p.read_text(encoding="utf8"))


@api.get("/api/jobs/{jid}")
def status(jid: str):
    if jid in jobs:
        return jobs[jid]
    return dict(status="done", stage=10, config=result(jid)["config"])


@api.delete("/api/jobs/{jid}")
def cancel(jid: str):
    if jid in jobs:
        jobs[jid]["cancel"] = True
    return {"ok": True}


@api.get("/api/results")
def history():
    return sorted(
        [result(p.parent.name) for p in ROOT.glob("*/result.json")],
        key=lambda r: r["created"],
        reverse=True,
    )


@api.get("/api/results/{jid}")
def get(jid: str):
    return result(jid)


@api.patch("/api/results/{jid}")
def rename(jid: str, data: dict):
    r = result(jid)
    r["name"] = str(data.get("name", "")).strip()[:72] or r["name"]
    save(ROOT / jid, r)
    return r


@api.delete("/api/results/{jid}")
def remove(jid: str):
    result(jid)
    shutil.rmtree(ROOT / jid)
    jobs.pop(jid, None)
    return dict(ok=True)


@api.get("/api/results/{jid}/{file}")
def artifact(jid: str, file: str, sections: str = "maps,metrics,methods"):
    r = result(jid)
    folder = ROOT / jid
    assets = ["transitions.tif", "changes.png", "codes.png"] + [
        f"{k}{i}.png"
        for k in ("class", "ndvi", "ndwi", "ndbi")
        for i in range(len(r["obs"]))
    ]
    if file in assets:
        return FileResponse(folder / file)
    headers = {"Content-Disposition": f"attachment; filename=GeoShift-{jid}-{file}"}
    if file == "matrix.csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["From", "To", "Pixels", "Square km", "Start", "End"])
        for i, row in enumerate(r["matrix"]):
            for j, n in enumerate(row):
                w.writerow(
                    [
                        LABELS[i],
                        LABELS[j],
                        n,
                        round(n * AREA, 4),
                        r["config"]["a"],
                        r["config"]["b"],
                    ]
                )
        return Response(buf.getvalue(), media_type="text/csv", headers=headers)
    if file == "area.geojson":
        return JSONResponse(
            dict(
                type="Feature",
                geometry=mapping(Polygon(r["config"]["ring"])),
                properties=dict(
                    name=r["name"], area_km2=r["area"], changed_km2=r["changed"] * AREA
                ),
            ),
            headers=headers,
        )
    if file == "report.pdf":
        buf = io.BytesIO()
        p = Canvas(buf, pagesize=(595, 842))
        y = 0

        def page():
            nonlocal y
            p.setFillColorRGB(0.8, 0.94, 0.46)
            p.rect(0, 760, 595, 82, fill=1, stroke=0)
            p.setFillColorRGB(0.09, 0.19, 0.12)
            p.setFont("Helvetica-Bold", 23)
            p.drawString(36, 790, "GeoShift  /  " + jid)
            y = 730

        def line(s, big=False):
            nonlocal y
            font = "Helvetica-Bold" if big else "Helvetica"
            size = 15 if big else 11
            for part in simpleSplit(s, font, size, 520):
                if y < 40:
                    p.showPage()
                    page()
                p.setFont(font, size)
                p.drawString(36, y, part)
                y -= 24 if big else 17

        page()
        line(r["name"], True)
        line(
            f"{r['config']['a']}  to  {r['config']['b']}    /    EPSG {r['projection']}    /    {r['version']}"
        )
        line(
            f"Boundary {r['area']:.4f} km²   |   Resolved {r['known'] * AREA:.4f} km²   |   Changed {r['changed'] * AREA:.4f} km²"
        )
        line(
            f"Excluded pixels {r['inside'] - r['valid']}   |   Unresolved pairs {r['valid'] - r['known']}"
        )
        if "maps" in sections:
            line("Full scenes  /  start and end", True)
            for i, o in enumerate([r["obs"][0], r["obs"][-1]]):
                p.drawImage(
                    str(ROOT / Path(o["preview"]).name), 36 + i * 264, y - 251, 251, 251
                )
            y -= 273
            line("Detected transitions in selection  /  destination class", True)
            p.drawImage(
                str(ROOT / Path(r["obs"][-1]["preview"]).name), 36, y - 209, 209, 209
            )
            p.drawImage(str(folder / "changes.png"), 36, y - 209, 209, 209, mask="auto")
            for i, color in enumerate(COLORS[:5]):
                p.setFillColor(color)
                p.rect(270, y - 36 * i - 17, 14, 14, fill=1, stroke=0)
                p.setFillColorRGB(0.09, 0.19, 0.12)
                p.drawString(300, y - 36 * i - 15, LABELS[i])
            y -= 235
        if "metrics" in sections:
            if y < 500:
                p.showPage()
                page()
            line("Transitions  /  square kilometres", True)
            for t in r["transitions"]:
                line(t["name"].replace("→", "to") + f"    {t['count'] * AREA:.4f}")
            line("Mean NDVI, NDWI and NDBI", True)
            for f in r["frames"]:
                line(f"{f['date']}    {f['indices']}    ({f['count']} pixels)")
        if "methods" in sections:
            if y < 200:
                p.showPage()
                page()
            line("Sources and method", True)
            for o in r["obs"]:
                line(o["id"])
            line(
                f"Sentinel-2 L2A, 20 m common grid. SCL 4-6. Dense NDVI threshold {r['config']['threshold']}. Tile cloud limit {r['config']['cloud']}%."
            )
        line("Generated " + now()[:10] + "  /  " + CAT[r["config"]["key"]]["name"])
        if r["transitions"]:
            t = r["transitions"][0]
            line(
                "Largest shift: "
                + t["name"].replace("→", "to")
                + f"  {t['count'] * AREA:.4f} km²"
            )
        if r.get("validation"):
            v = r["validation"]
            line(
                f"Development sample only. Water-loss intersection / union: {v['hits']} / {v['union']}. Correct: {v['correct']} / {v['n']} resolved samples."
            )
        line(
            "Contains modified Copernicus Sentinel data. Screening estimates only. No independent validation. Season, haze, registration and bare soil can mimic changes. Verify on site."
        )
        p.save()
        return Response(buf.getvalue(), media_type="application/pdf", headers=headers)
    raise HTTPException(404)


@api.get("/{path:path}")
def static(path: str):
    if path == "favicon.ico":
        return Response(status_code=204)
    if not path:
        path = "index.html"
    elif path.split("/")[0] in (
        "dashboard",
        "analysis",
        "explorer",
        "history",
        "locations",
        "settings",
        "about",
        "how-it-works",
    ):
        path = "platform.html"
    p = (BASE / path).resolve()
    if (
        p.parent not in (BASE, BASE / "vendor", BASE / "data")
        or p.suffix
        not in (
            ".js",
            ".html",
            ".css",
            ".svg",
            ".woff2",
            ".png",
            ".jpg",
            ".md",
            ".webp",
            ".json",
        )
        or not p.is_file()
    ):
        raise HTTPException(404)
    return FileResponse(p)


if __name__ == "__main__":
    import uvicorn

    catalog()
    uvicorn.run(api, host="127.0.0.1", port=8140)
