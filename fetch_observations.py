"""Fetch real Sentinel-2 COG windows from the pinned Earth Search catalog."""

from pathlib import Path
import rasterio as rio
from rasterio.enums import Resampling
import numpy as np, json, concurrent.futures as futures, time, os

folders = sorted(Path("observations").glob("*/catalog.json"))
bands = ["SCL", "B02", "B03", "B04", "B08", "B11"]
cache = Path(os.environ.get("TEMP", "/tmp")) / "geoshift-cog"
cache.mkdir(exist_ok=True)


def read(task):
    o, b = task
    dest = cache / (o["id"] + str(o["x"]) + str(o["y"]) + b + ".npy")
    if dest.exists():
        return
    for trial in range(3):
        try:
            with rio.Env(
                GDAL_HTTP_TIMEOUT="40",
                GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                CPL_VSIL_CURL_USE_HEAD="NO",
                GDAL_HTTP_MULTIRANGE="SERIAL",
            ):
                with rio.open(o["base"] + "/" + b + ".tif") as ds:
                    assert ds.crs.to_epsg() == o["epsg"]
                    a = ds.read(
                        1,
                        window=ds.window(
                            o["x"], o["y"] - 10240, o["x"] + 10240, o["y"]
                        ),
                        out_shape=(512, 512),
                        resampling=Resampling.nearest
                        if b == "SCL"
                        else Resampling.average,
                    )
                    np.save(dest, a)
                    print(
                        o["id"],
                        b,
                        int(a.mean()),
                        round(float(np.mean(a > 0)), 2),
                        flush=True,
                    )
                    return
        except Exception as e:
            print("retry", o["id"], b, str(e)[:100], flush=True)
            time.sleep(2)


def package():
    for path in folders:
        for o in json.loads(path.read_text())["obs"]:
            files = [
                cache / (o["id"] + str(o["x"]) + str(o["y"]) + b + ".npy")
                for b in bands
            ]
            if not all(f.exists() for f in files):
                continue
            data = np.stack([np.load(f) for f in files])
            np.savez_compressed(path.parent / (o["date"] + ".npz"), data=data)


if __name__ == "__main__":
    jobs = [
        (o, b) for b in bands for p in folders for o in json.loads(p.read_text())["obs"]
    ]
    with futures.ThreadPoolExecutor(10) as pool:
        list(pool.map(read, jobs))
    package()
