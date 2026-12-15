"""Local training runs. A SQLite transaction publishes weights and metrics together."""
import io
import json
import os
import sqlite3
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

import numpy as np

from .model import BLOB, K, ROOT, SEEDS, Circuit, Session

DB = Path(os.environ.get("FLYMATH_DB", ROOT / "runs" / "lab.sqlite3")).resolve()


@contextmanager
def database():
    DB.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB, timeout=15)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS runs(
                name TEXT PRIMARY KEY, lesson TEXT, seed INTEGER, shuffle INTEGER,
                trial INTEGER, state BLOB, last TEXT, owner TEXT, goal INTEGER,
                backend TEXT, message TEXT, updated REAL)""")
            conn.execute("""CREATE TABLE IF NOT EXISTS metrics(
                name TEXT, trial INTEGER, hits INTEGER, mae REAL, loss REAL,
                PRIMARY KEY(name,trial))""")
            yield conn
    finally:
        conn.close()


def serialize(model):
    buf = io.BytesIO()
    np.savez(buf, version=1, data=BLOB, lesson=model.lesson, seed=model.seed,
             shuffle=-1 if model.circuit.shuffle_seed is None else model.circuit.shuffle_seed,
             trials=model.trials, delta=model.delta, cov=model.cov)
    return buf.getvalue()


def restore(data, backend="scipy", circuit=None):
    with np.load(io.BytesIO(data), allow_pickle=False) as f:
        if f["version"].item() != 1 or f["data"].item() != BLOB:
            raise ValueError("Incompatible checkpoint")
        shuffle = f["shuffle"].item()
        shuffle = None if shuffle == -1 else shuffle
        if circuit is None:
            circuit = Circuit(shuffle)
        if circuit.shuffle_seed != shuffle:
            raise ValueError("Wrong wiring")
        model = Session(circuit, f["lesson"].item(), f["seed"].item(), backend)
        model.trials = f["trials"].item()
        model.delta, model.cov = f["delta"], f["cov"]
    if (model.trials < 0 or model.delta.shape != (K,) or model.cov.shape != (K, K)
            or not np.isfinite(model.cov).all() or not np.isfinite(model.delta).all()
            or np.any(abs(model.delta) > circuit.limit)):
        raise ValueError("Invalid training state")
    model.apply()
    return model


def create(name, lesson, seed, control=False, checkpoint=None):
    shuffle = 109 + SEEDS.index(seed) if control else None
    model = restore(checkpoint) if checkpoint else Session(Circuit(shuffle), lesson, seed)
    if (model.lesson, model.seed, model.circuit.shuffle_seed) != (lesson, seed, shuffle):
        raise ValueError("Use a matching lesson, split and wiring for this checkpoint")
    score = model.evaluate()
    with database() as db:
        db.execute("INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                   (name, lesson, seed, shuffle, model.trials, serialize(model),
                    "[]", "", model.trials, "scipy", "Ready", time.time()))
        db.execute("INSERT INTO metrics VALUES(?,?,?,?,?)",
                   (name, model.trials, score["hits"], score["mae"], None))


def names():
    with database() as db:
        return [row[0] for row in db.execute("SELECT name FROM runs ORDER BY rowid DESC")]


def snapshot(name):
    with database() as db:
        db.execute("BEGIN")
        row = db.execute("SELECT * FROM runs WHERE name=?", (name,)).fetchone()
        if not row:
            raise KeyError(name)
        history = db.execute("""SELECT trial,hits,mae,loss FROM metrics WHERE name=?
            ORDER BY trial DESC LIMIT 500""", (name,)).fetchall()
        return dict(row), [dict(r) for r in reversed(history)]


def claim(name, count, backend):
    if count < 1:
        raise ValueError("Choose a positive trial count")
    token = uuid.uuid4().hex
    with database() as db:
        updated = db.execute("""UPDATE runs SET owner=?,goal=trial+?,backend=?,
            message='Training',updated=? WHERE name=? AND owner=''""",
                             (token, count, backend, time.time(), name))
        if not updated.rowcount:
            raise ValueError("Unknown run or already training")
    return token


def stop(name, token=None, message="Paused"):
    with database() as db:
        db.execute("""UPDATE runs SET owner='',message=?,updated=?
            WHERE name=? AND owner!='' AND (? IS NULL OR owner=?)""",
                   (message, time.time(), name, token, token))


def work(name, token, delay=0):
    """Advance in batches. A revoked worker cannot overwrite a newer run."""
    try:
        row, _ = snapshot(name)
        if row["owner"] != token:
            return
        model = restore(row["state"], row["backend"])
        recent = json.loads(row["last"])
        while model.trials < row["goal"]:
            size = min(20 - model.trials % 20, row["goal"] - model.trials)
            batch = [model.train() for _ in range(size)]
            loss = sum((r["answer"] - r["raw"])**2 for r in batch) / size
            recent = (batch[::-1] + recent)[:40]
            result = model.evaluate()
            done = model.trials == row["goal"]
            with database() as db:
                updated = db.execute("""UPDATE runs SET trial=?,state=?,last=?,updated=?,
                    owner=?,message=? WHERE name=? AND owner=?""",
                    (model.trials, serialize(model), json.dumps(recent), time.time(),
                     "" if done else token, "Complete" if done else "Training", name, token))
                if not updated.rowcount:
                    return
                db.execute("INSERT INTO metrics VALUES(?,?,?,?,?)",
                           (name, model.trials, result["hits"], result["mae"], loss))
            if not done and delay:
                time.sleep(delay)
    except BaseException as exc:
        stop(name, token, f"Stopped • {type(exc).__name__} {exc}")
        raise
