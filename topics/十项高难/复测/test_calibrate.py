import json
import math
import subprocess
import sys
import unittest
from pathlib import Path

from calibrate import calibrate, unique_object


HERE = Path(__file__).resolve().parent
EXAMPLE = HERE / "example.json"


class CalibrationTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(EXAMPLE.read_text(encoding="utf-8"))
        self.train = self.data["calibration"]
        self.test = self.data["validation"]

    def test_cli(self):
        output = subprocess.check_output(
            [sys.executable, "-B", "-X", "utf8", HERE / "calibrate.py", EXAMPLE])
        result = json.loads(output)
        self.assertEqual(result["kind"], "example")
        self.assertEqual(result["closest_group"], "group-A")
        self.assertAlmostEqual(result["validation"]["serial"]["K"], 0.92)

    def test_median_and_direction(self):
        self.train[1]["local_s"]["group-B"] = [9000, 9, 8]
        result = calibrate(self.data)["ranking"][1]["cases"]["solve-A"]
        self.assertEqual(result["local_s"], 9)
        self.assertAlmostEqual(result["r"], 4 / 3)
        self.assertAlmostEqual(result["K"], 0.75)

    def test_serial_and_different_critical_branches(self):
        result = calibrate(self.data)["ranking"][0]
        self.assertAlmostEqual(result["serial"]["K"], 51.9 / 50)
        self.assertAlmostEqual(result["overlap"]["K"], 23 / 24)
        self.assertAlmostEqual(result["by_block"]["K"], 29.1 / 30)
        self.assertAlmostEqual(result["worst_factor"], 1.15)

    def test_validation_does_not_reselect(self):
        self.test[0]["local_s"]["group-A"] = [300, 300, 300]
        result = calibrate(self.data)
        self.assertEqual(result["closest_group"], "group-A")
        self.assertEqual(result["validation"]["worst_factor"], 20)

    def test_symmetric_penalty_and_ties(self):
        for row in self.train:
            row["reference_s"] = [2] * 3
            row["local_s"] = {"group-B": [4] * 3, "group-A": [1] * 3}
        self.assertEqual(calibrate(self.data)["closest_group"], "group-A")
        self.train[-1]["local_s"]["group-B"] = [2] * 3
        self.assertEqual(calibrate(self.data)["closest_group"], "group-B")

    def test_invalid_seconds(self):
        for bad in [[], [1, 2], [1, 2, None], [1, True, 3], [1, 0, 3], [1, -1, 2],
                    [math.inf, 2, 3], [math.nan, 2, 3]]:
            with self.subTest(samples=bad), self.assertRaises(ValueError):
                self.train[0]["reference_s"] = bad
                calibrate(self.data)

    def test_missing_group(self):
        del self.train[1]["local_s"]["group-B"]
        with self.assertRaises(ValueError):
            calibrate(self.data)

    def test_validation_needs_winner(self):
        del self.test[0]["local_s"]["group-A"]
        with self.assertRaises(ValueError):
            calibrate(self.data)

    def test_validation_can_measure_winner_only(self):
        self.test[0]["local_s"]["group-B"] = []
        with self.assertRaises(ValueError):
            calibrate(self.data)
        del self.test[0]["local_s"]["group-B"]
        self.assertEqual(calibrate(self.data)["validation"]["group"], "group-A")

    def test_missing_or_reused_validation(self):
        self.test[0]["id"] = self.train[0]["id"]
        with self.assertRaises(ValueError):
            calibrate(self.data)
        self.test.clear()
        with self.assertRaises(ValueError):
            calibrate(self.data)

    def test_bad_count(self):
        for bad in [True, 0, -1, 1.5, "2"]:
            with self.subTest(count=bad), self.assertRaises(ValueError):
                self.train[0]["count"] = bad
                calibrate(self.data)

    def test_duplicate_key(self):
        with self.assertRaises(ValueError):
            json.loads('{"A": 1, "A": 2}', object_pairs_hook=unique_object)


if __name__ == "__main__":
    unittest.main()
