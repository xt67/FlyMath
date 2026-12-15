import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

from lab import storage
from lab.model import Circuit, DATA, E, K, N, SEEDS, Session, split


class TestModel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c = Circuit()

    def test_wiring(self):
        c = self.c
        self.assertEqual(c.positions.shape, (N, 3))
        self.assertEqual(c.ptr[-1], E)
        self.assertEqual(c.internal.sum(), 1656)
        self.assertEqual(len(set(c.dst)), K)
        self.assertEqual(c.internal[c.src].sum(), 48)
        other = Circuit(109)
        self.assertFalse(np.array_equal(other.target, c.target))
        np.testing.assert_array_equal(np.sort(other.target), np.sort(c.target))
        np.testing.assert_array_equal(other.base, c.base)

    def test_no_leakage(self):
        for seed in SEEDS:
            train, test = split(seed)
            self.assertEqual(len(train), 80)
            self.assertEqual(len(test), 20)
            self.assertEqual(len(set(train+test)), 100)
            self.assertTrue(all(10*(i % 10)+i//10 in test for i in test))
            s = Session(self.c, "add", seed)
            for _ in range(2):
                seen = []
                for _ in range(80):
                    seen.append(s.next_pair())
                    s.trials += 1
                self.assertEqual(sorted(seen), train)

    def test_gradient(self):
        s = Session(self.c, "mul")
        _, grad, frames = s.predict(36, training=True)
        self.assertEqual(frames.shape, (13, N))
        for k in np.argsort(-abs(grad))[:5]:
            h = 1.e-6
            s.delta[k] = h
            s.apply()
            plus = s.predict(36)[0]["raw"]
            s.delta[k] = -h
            s.apply()
            minus = s.predict(36)[0]["raw"]
            s.delta[k] = 0
            s.apply()
            self.assertAlmostEqual((plus-minus)/(2*h*s.scale), grad[k], places=4)

    def test_resume(self):
        s = Session(self.c, "area")
        for _ in range(77):
            s.train()
        check = storage.serialize(s)
        clone = storage.restore(check)
        s.evaluate()
        for _ in range(10):
            self.assertEqual(s.train(), clone.train())
        np.testing.assert_array_equal(s.cov, clone.cov)
        np.testing.assert_array_equal(s.delta, clone.delta)
        self.assertTrue(np.all(abs(s.delta) <= self.c.limit))
        self.assertEqual(s.evaluate(), clone.evaluate())

    def test_reference(self):
        expected = json.loads((DATA/"benchmark.json").read_text())
        for row in (expected[0], expected[4], expected[9]):
            m = Session(Circuit(row["shuffleSeed"]), row["key"], row["seed"])
            self.assertEqual(m.test_ids, row["test"])
            self.assertEqual(m.evaluate()["mae"], row["baselineMAE"])
            for _ in range(row["trials"]):
                m.train()
            score = m.evaluate()
            self.assertEqual((score["hits"], score["mae"]), (row["hits"], row["mae"]))

    def test_torch_if_installed(self):
        try:
            import torch
        except ImportError:
            self.skipTest("Optional PyTorch not installed")
        for backend in ["cpu"] + (["cuda"] if torch.cuda.is_available() else []):
            m = Session(self.c, "sub", backend=backend)
            m.train()
            out, grad = m.autograd.step(52, m.delta)
            value, frames, slopes = self.c.simulate(52, m.matrix)
            self.assertAlmostEqual(value, out, places=8)
            np.testing.assert_allclose(grad, self.c.gradient(m.matrix, frames, slopes), atol=1e-8)

    def test_worker_ownership_and_stop(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(
                storage, "DB", Path(directory)/"runs.sqlite3"):
            storage.create("A", "mul", 9139)
            first = storage.claim("A", 41, "scipy")
            with self.assertRaises(ValueError):
                storage.claim("A", 1, "scipy")
            storage.stop("A", first)
            second = storage.claim("A", 21, "scipy")
            storage.work("A", first)
            storage.work("A", second)
            row, history = storage.snapshot("A")
            self.assertEqual([h["trial"] for h in history], [0, 20, 21])
            self.assertFalse(row["owner"])
            self.assertEqual(storage.restore(row["state"]).trials, 21)
