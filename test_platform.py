"""Run with python -m unittest test_platform against isolated result storage."""

import unittest, tempfile, json
from pathlib import Path
import numpy as np
import server as s


class Workflow(unittest.TestCase):
    def test_archive(self):
        original = s.ROOT
        self.addCleanup(setattr, s, "ROOT", original)
        with tempfile.TemporaryDirectory() as temp:
            s.ROOT = Path(temp)
            s.catalog()
            self.assertEqual(len(s.CAT), 4)
            for key, site in s.CAT.items():
                obs = site["obs"]
                self.assertTrue(all(o["available"] for o in obs))
                jid = s.uuid.uuid4().hex[:12]
                config = dict(
                    key=key,
                    a=obs[0]["date"],
                    b=obs[-1]["date"],
                    ring=list(site["boundary"]),
                    threshold=0.55,
                    cloud=100,
                    objective="All land cover",
                )
                s.jobs[jid] = {}
                s.compute(jid, config)
                self.assertEqual(s.jobs[jid]["status"], "done", s.jobs[jid])
                r = s.result(jid)
                self.assertAlmostEqual(r["area"], 104.8576, places=4)
                m = np.array(r["matrix"])
                self.assertEqual(m.sum(), r["valid"])
                self.assertEqual(m[:5, :5].sum(), r["known"])
                self.assertEqual(r["known"] - m[:5, :5].trace(), r["changed"])
                self.assertEqual(
                    sum(t["count"] for t in r["transitions"]), r["changed"]
                )
                for axis, i in [(1, 0), (0, -1)]:
                    np.testing.assert_array_equal(
                        m.sum(axis=axis), r["frames"][i]["classes"]
                    )
                with s.rasterio.open(s.ROOT / jid / "transitions.tif") as raster:
                    self.assertEqual(raster.crs.to_epsg(), obs[0]["epsg"])
                    np.testing.assert_array_equal(
                        np.bincount(raster.read(1).ravel(), minlength=37)[1:], m.ravel()
                    )
                self.assertTrue(s.artifact(jid, "report.pdf").body.startswith(b"%PDF"))
                print(key, r["changed"], r["validation"])
                s.remove(jid)
                s.jobs[jid] = {}
                s.compute(jid, dict(config, b=config["a"]))
                self.assertEqual(s.jobs.pop(jid)["status"], "failed")
                with self.assertRaises(ValueError):
                    s.geometry(key, [[0, 0], [0, 1], [1, 1]])


if __name__ == "__main__":
    unittest.main()
