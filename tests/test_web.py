"""The classroom must expose only results computed by the Python engine."""
import base64
import unittest

import numpy as np

from api.index import app
from lab.model import N, Circuit, Session
from lab.storage import restore


class PublicLabTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.params = {"lesson": "add", "wiring": "fly", "seed": 9139}

    def call(self, action, **params):
        return self.client.post("/api/index", json={**self.params, "action": action, **params})

    def test_classroom_and_assets(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        for control in ("world", "center", "speeds", "pass", "single", "resetBtn",
                        "toggle", "inspect", "all", "test", "load", "trace", "cells"):
            self.assertIn(f'id="{control}"'.encode(), page.data)
        self.assertNotIn(b"engine.js", page.data)
        for path in ("scene.js", "classroom.js", "style.css", "data/classroom.png",
                     "vendor/three.min.js", "vendor/three.LICENSE.txt"):
            with self.client.get("/" + path) as response:
                self.assertEqual(response.status_code, 200)

    def test_step_and_traces(self):
        initial = self.call("sync").get_json()
        self.assertEqual(initial["preview"]["row"]["question"], "1 + 1")
        packet = self.call("advance", base=initial["base"], count=1).get_json()
        first = packet["batch"][0]
        model = Session(Circuit(), "add")
        self.assertEqual(model.train()["raw"], first["row"]["raw"])
        self.assertEqual(first["row"]["guess"], 0)
        self.assertEqual(first["row"]["answer"], 2)
        self.assertEqual(packet["exam"]["trial"], 1)
        sample = first["sample"]
        self.assertEqual(len(base64.b64decode(sample["cells"])), N*12)
        expected = abs(model.last_frames[1:, model.circuit.internal == 1]).mean(axis=1)
        np.testing.assert_allclose(expected, sample["traces"][1])

    def test_pause_resume_inside_a_batch(self):
        initial = self.call("sync").get_json()["base"]
        packet = self.call("advance", base=initial, count=20).get_json()
        paused = self.call("sync", base=initial, skip=7).get_json()
        self.assertEqual(paused["exam"]["trial"], 7)
        resumed = self.call("advance", base=paused["base"], count=13).get_json()
        self.assertEqual(resumed["base"], packet["base"])
        self.assertEqual(resumed["batch"], packet["batch"][7:])
        self.assertEqual(resumed["exam"], packet["exam"])

    def test_full_pass_and_preview(self):
        base = None
        for _ in range(4):
            packet = self.call("advance", base=base, count=20).get_json()
            base = packet["base"]
        self.assertEqual(base["trial"], 80)
        self.assertEqual(packet["exam"]["hits"], 20)
        probe = self.call("probe", base=base, pair=36).get_json()
        self.assertTrue(probe["held"])
        self.assertEqual(probe["row"]["guess"], 9)
        report = self.call("export", base=base).get_json()
        self.assertEqual(len(report["connections"]), 96)
        self.assertEqual(len(report["cov"]), 96*96)
        self.assertEqual(report["test"], packet["exam"])

    def test_trained_checkpoint_and_resume(self):
        data = self.call("load", lesson="area").get_json()
        self.assertEqual(data["exam"]["hits"], 8)
        self.assertEqual(len(data["recent"]), 40)
        checkpoint = self.call("download", lesson="area", base=data["base"])
        model = restore(checkpoint.data)
        self.assertEqual((model.lesson, model.trials), ("area", 240))
        row = self.call("advance", lesson="area", base=data["base"], count=1).get_json()
        self.assertEqual(model.train()["raw"], row["batch"][0]["row"]["raw"])
        self.assertEqual(row["exam"]["trial"], 241)

    def test_shuffled_run_and_invalid_input(self):
        state = self.call("advance", wiring="shuffle", count=1).get_json()
        shuffled = restore(self.call("download", wiring="shuffle", base=state["base"]).data)
        self.assertEqual(shuffled.circuit.shuffle_seed, 109)
        for kwargs in (dict(count=21), dict(skip=-1), dict(base={"data": "broken"}),
                       dict(lesson="other"), dict(seed=2), dict(wiring="unknown")):
            self.assertEqual(self.call("advance", **kwargs).status_code, 400)
        self.assertEqual(self.call("load", wiring="shuffle").status_code, 400)
        self.assertEqual(self.call("probe", pair=100).status_code, 400)
