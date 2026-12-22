# GeoShift

GeoShift is a local, single-user land change workbench. The homepage retains its historical NASA studies and local file tools. The dashboard launches a separate Sentinel-2 workflow with a repeatable Python analysis for each new study.

## Run locally

Use Python 3.11 or newer with binary wheels for the GIS dependencies. From the repository root on Windows run

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python server.py
```

On macOS or Linux use `.venv/bin/python` in the last two commands. Open [GeoShift](http://127.0.0.1:8140/) or [the atlas](http://127.0.0.1:8140/dashboard). Keep the service running. No secrets or environment variables are required with this installation. A static preview alone supports only the original site.

## Three-minute demo

1. Click **Explore changes**. Select **Aral Sea** on the atlas. Keep the full boundary for the shoreline check. To experiment later, use two clicks for a rectangle or finish a polygon after three or more vertices.
2. Select **Analyze area**, use the first and last observations and choose **Water**. Keep default thresholds. Review the configuration and run.
3. Use **Compare** to move the divider across the coast. In **Changes** turn off all transitions, then isolate water to bare ground. Click a patch to see approximate coordinates and its four-connected area.
4. Check the area matrix, NDWI in **Impact**, and the dated observations in **Timeline**. Review the quality notes. Choose **Report** for PDF, CSV, GeoJSON or GeoTIFF. History reopens completed studies after a restart.
5. Try Rondônia for vegetation, Wadi As-Sirhan for field patterns or the Dubai coast for construction candidates. The objective sets the focus of the explanation. It does not retrain the classifier.

## Data and architecture

The FastAPI service serves the existing homepage, the routed platform and local API on loopback. Browser preferences, saved boundaries and the draft use local storage per origin. Jobs run in a two-worker queue. Completed results and artifacts are under `.runtime`. In-flight jobs cannot resume after shutdown. There is no authentication or tenant isolation. Keep the server local.

The archive contains modified Copernicus Sentinel-2 L2A data from [Earth Search](https://earth-search.aws.element84.com/v1) and [Sentinel COGs](https://registry.opendata.aws/sentinel-2-l2a-cogs/). Four 10.24 km squares each have four dates from 2019 to 2026. Source IDs, window origins, cloud percentages, reflectance offsets and asset URLs are pinned in `observations/*/catalog.json`. The 16 compressed data windows are included. Optionally run `python fetch_observations.py` with network access to rebuild them from the pinned sources. The map uses Leaflet and Natural Earth. Optional street and terrain tiles use OpenStreetMap and OpenTopoMap online.

### Analysis S2-1.1

- Rasterio reads a 512 × 512 UTM grid, averaging finer reflectance bands and preserving scene labels with nearest-neighbor sampling. The service checks grid, projection and shape. It assumes product georegistration and does not correct residual subpixel motion.
- WGS84 single polygons are projected into the scene CRS. Boundaries must fit inside one scene and cover at least 1,600 m². Area uses polygon geometry. Pixel statistics use centers and 400 m² per cell. At least four valid endpoint pairs are required.
- The cloud ceiling applies to source tiles. Per-pixel masking keeps SCL 4, 5 and 6 with positive signals in all bands. Both endpoints must pass. Intermediate frames also require valid observations on that date.
- NDVI, NDWI and NDBI use normalized differences of B08/B04, B03/B08 and B11/B08 respectively. Ordered rules assign water for B11 below 1200 with NDWI above 0.15 or positive NDWI and SCL 6. Dense vegetation starts at the selected NDVI cutoff, other vegetation at 0.25. Built-like pixels require NDBI above 0.08, NDVI below 0.2 and B04 below 2300. Remaining SCL 5 or high-SWIR SCL 6 pixels are bare or sparse. Others are unresolved. Band cutoffs are in stored units.
- The matrix includes unresolved pixels. Change percentages exclude invalid and unresolved pairs. GeoTIFF value 0 means excluded. Other values equal 1 + 6 × original class + final class with zero-based indices in the raster tags. GeoJSON exports the selected boundary. CSV contains all transitions.
- Run `python -m unittest test_platform` in the same environment for grid, area, matrix, raster and report checks. Tests use temporary storage.

### Validation and limits

For Aral Sea, 23 August 2019 to 19 July 2026, seven shoreline transects were visually marked from the RGB previews. See `ARAL_SHORES` in server.py. Of 210 sampled pixels, 196 were resolved. Of 44 visually marked loss points, 35 were resolved and 34 detected. Water-loss IoU was 34/48 (70.8%) and binary agreement was 182/196 (92.9%). The sample exposed the original SCL-only water error and informed the revised rule. This is a development check, with no independent test set or transferable accuracy claim. The earlier NASA workflow has [separate notes](ANALYSIS.md).

Only the four prepared footprints are searchable. No administrative boundary database, continuous worldwide imagery, live agent service or external AI credentials are configured. Insights use calculated rules. Wider coverage would need a scene search and processing service, additional imagery and validation labels. Crop identity, forest type and actual construction cannot be confirmed from these thresholds. Seasonality, shadow, bare soil and mixed pixels can affect results. Hydrological and ecosystem implications require independent observations.

