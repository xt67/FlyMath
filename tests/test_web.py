"""Exercise the same Flask entrypoint deployed on Vercel."""
import unittest

from api.index import app
from lab.storage import restore


class PublicLabTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_live_simulation(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn(b"20 / 20", page.data)
        self.assertEqual(page.data.count(b'class="layer'), 12)
        self.assertNotIn(b"<script", page.data)
        self.assertIn(b"3 \xc3\x97 6 = <strong>18", page.data)

    def test_actions(self):
        for action, target in [("train", 160), ("step", 81), ("reset", 0)]:
            response = self.client.get("/api/index", query_string={"action": action})
            self.assertIn(f"Trials</small><b>{target}</b>".encode(), response.data)
        page = self.client.get("/?lesson=area&action=finish")
        self.assertIn(b"8 / 20", page.data)
        page = self.client.get("/?lesson=area&action=finish&wiring=shuffled")
        self.assertIn(b"13 / 20", page.data)

    def test_download_resumes_and_input_is_bounded(self):
        response = self.client.get("/?trials=9999999&action=download&lesson=area&seed=0")
        model = restore(response.data)
        self.assertEqual((model.seed, model.trials), (9139, 240))
        self.assertEqual(model.evaluate()["hits"], 8)
        self.assertEqual(model.train()["trial"], 241)
        page = self.client.get("/?lesson=oops&trials=oops&b=100&a=-1")
        self.assertIn(b"0 \xc3\x97 9", page.data)
