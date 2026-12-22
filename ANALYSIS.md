# GeoShift • Land transformation study

Open index.html or serve the folder with python -m http.server 8137 --bind 127.0.0.1. Select Analysis, choose a region, and run a detailed scan. Layers switches regions and dates, toggles the masks and shows areas. Evidence links an 8 × 8 density grid to two registered image crops. Reports include methods, scene context, suggested verification and download controls.

## Sources and spatial coverage

The original inputs are public NASA Earth Observatory images. The registered views cover the smaller published scale-reference frames. All areas refer to those frames only. Dates come from the NASA filenames, including day-of-year codes.

| Scene and source | Dates | Instrument | Approximate scale from labeled bar |
|---|---|---|---|
| [Rondônia](https://science.nasa.gov/earth/earth-observatory/world-of-change/amazon-deforestation/) | 2000-07-30 and 2012-07-18 | Terra MODIS | 10 km in 40 pixels |
| [Aral Sea](https://science.nasa.gov/earth/earth-observatory/world-of-change/aral-sea/) | 2000-08-25 and 2018-08-21 | Terra MODIS | 50 km in 88 pixels |
| [Dubai](https://science.nasa.gov/earth/earth-observatory/world-of-change/dubai/) | 2000-11-11 and 2011-04-25 | Terra ASTER | 1 km in 43 pixels |
| [Wadi As-Sirhan](https://science.nasa.gov/earth/earth-observatory/crop-circles-in-the-desert-77900/) | 1987-02-05 and 2012-01-17 | Landsat 5 TM and Landsat 7 ETM+ | 10 km in 66 pixels |

The original A and B JPEGs remain in the project root. The Scale.jpg files in data contain the published reference frames. Their annotations do not enter the detector. The full Saudi images are saudiarabia_tm5_1987036_lrg.jpg and saudiarabia_etm_2012017_lrg.jpg from NASA image record 77900.

## Reproducing the outputs

Install numpy and opencv-python. Run python vision.py from the project root and then python verify_vision.py. Refresh the page with the cache disabled after rebuilding. The earlier build_samples.py RGB prototype is unused. Registered products live under data. The browser loads the processed masks and totals, with no model API. The old RGB history is retained under geo-v1, separately from geo-registered-v1.

1. Match each scale reference to one high-resolution image with local contrast enhancement, SIFT descriptors, FLANN matching, a 0.76 ratio test and a RANSAC similarity transform. Use the resulting crop on both inputs.
2. Estimate a second similarity transform from the later crop to the earlier crop. Require at least ten inliers and reject implausible scale or displacement. Use bilinear interpolation. The median residual below uses fitting inliers, so it cannot establish independent geographic accuracy.
3. Exclude edges, near-black fill and saturated highlights. Apply an additional haze and cloud color heuristic in Brazil. Apply scene-specific thresholds to display RGB and connected component filtering. The full rules are in vision.py. Scene identities and sensor types are given in advance.
4. For each category, multiply detected pixel count by the square of the scale-bar distance per pixel. Quick mode samples every fourth row and column and weights each hit by 16. Full masks remain visible in both modes. Two disjoint layers per scene can be summed without double-counting. Density percentages divide by eligible samples only.
5. Evaluate the primary layer against the fixed point labels in data/reference.json. Check that grid counts, masks and predicted labels agree using verify_vision.py.

## Observed detailed results

| Primary change | Estimated km² | Inliers | Median residual, px | TP / TN / FP / FN | Sample accuracy | Positive point IoU |
|---|---:|---:|---:|---|---:|---:|
| Vegetation loss | 3,920 | 44 | 0.57 | 4 / 12 / 0 / 8 | 66.7% | 33.3% |
| Water loss | 15,700 | 194 | 0.39 | 12 / 12 / 0 / 0 | 100% | 100% |
| Coastal construction | 7.60 | 21 | 0.39 | 10 / 11 / 1 / 2 | 87.5% | 76.9% |
| New green fields | 1,090 | 247 | 0.24 | 9 / 11 / 1 / 3 | 83.3% | 69.2% |

The assistant visually assigned 12 positive and 12 negative points per scene before computing the masks. Coordinates use the top-left origin of the 720-pixel-wide reference frame. These deliberately selected points are neither an independent human survey nor a random sample. Labels can be imprecise at boundaries and on small crop circles. No external ground truth was available. Accuracy is (TP + TN) / evaluated points. Point IoU is TP / (TP + FP + FN), not polygon overlap. No points were excluded in this run. Secondary layers lack reference labels.

## Limits and environmental interpretation

- Forest clearing can fragment habitat. The vegetation-loss rule missed eight of twelve labeled positives, so mapped loss is particularly uncertain. Regrowth can also reflect different seasonal colors.
- Water retreat can expose salty sediment. Shadows and green water can shift the estimate. Perfect agreement on 24 selected points does not establish regional accuracy.
- Dubai includes a water-to-bright-surface mask for coastal reclamation and a separate texture increase proxy for inland development. The latter estimates about 16.0 km² and may include roads, earthworks or shadows. Neither layer is a building inventory.
- Irrigated fields may increase groundwater demand. Green and dark patches in this false-color scene cannot establish crop species, yields or water withdrawals.
- These are rendered JPEGs, without georeferenced footprints, reflectance calibration or a reliable cloud mask. No NDVI, NDWI, emissions or measured causal impacts are claimed. The scale assumes square pixels and constant distance across the crop. One pixel of bar-reading error alone can change area by roughly 2–5%. Seasonal variation, haze, color balancing and registration errors add uncertainty.
- For policy decisions, use calibrated and cloud-masked imagery in an equal-area projection with independent, spatially stratified labels. Before extending to another region, verify the viewing bands, registration and decision thresholds.
