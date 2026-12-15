import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from lab import storage
from lab.model import ROOT


class TestDashboard(unittest.TestCase):
    def test_run_controls(self):
        try:
            import streamlit
            from streamlit.testing.v1 import AppTest
        except ImportError:
            self.skipTest("Dashboard dependencies not installed")
        if tuple(map(int, streamlit.__version__.split(".")[:2])) < (1, 51):
            self.skipTest("Dashboard needs Streamlit 1.51 or newer")
        with tempfile.TemporaryDirectory() as directory, patch.object(
                storage, "DB", Path(directory) / "test.sqlite3"), patch.dict(
                    os.environ, {"FLYMATH_DB": str(Path(directory)/"test.sqlite3")}):
            app = AppTest.from_file(str(ROOT/"app.py"), default_timeout=25).run()
            self.assertFalse(app.exception)
            self.assertEqual(app.metric[0].value, "0")
            app.text_input[0].set_value("Probe")
            app.selectbox[1].select("mul")
            next(b for b in app.button if b.label == "Create run").click().run()
            self.assertFalse(app.exception)
            self.assertEqual(app.selectbox[0].value, "Probe")
            next(b for b in app.button if b.label == "Step one trial").click().run()
            for _ in range(100):
                if not storage.snapshot("Probe")[0]["owner"]:
                    break
                time.sleep(.15)
            app.run()
            self.assertFalse(app.exception)
            self.assertEqual(app.metric[0].value, "1")
            next(b for b in app.button if b.label == "Play").click().run()
            self.assertFalse(app.exception)
            self.assertEqual(storage.snapshot("Addition 01")[0]["trial"], 0)
