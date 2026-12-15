"""Serve the classroom and compute its trials using the Python rate model."""
import base64
from functools import lru_cache
import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"

import numpy as np
from flask import Flask, Response, render_template, request

from lab.model import K, LESSONS, ROOT, SEEDS, Circuit, Session
from lab.storage import serialize

app = Flask(__name__, template_folder=str(ROOT / "templates"),
            static_folder=str(ROOT / "public"), static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 130_000
NAMES = dict(add="Addition", sub="Subtraction", mul="Multiplication",
             diff="Derivatives", area="Definite integrals")
TRIANGLE = np.tril_indices(K)
MAX_BATCH = 20


@lru_cache(maxsize=6)
def circuit(shuffle):
    return Circuit(shuffle)


def encode(array):
    return base64.b64encode(array.tobytes()).decode("ascii")


def checkpoint(model):
    # Symmetric covariance needs only one triangle. This is a fixed-length
    # binary record, never an executable or compressed user-supplied archive.
    packed = np.concatenate((model.delta, model.cov[TRIANGLE])).astype("<f8")
    return dict(trial=model.trials, data=encode(packed))


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError("Invalid trial or batch size")
    return value


def resume(model, base, skip):
    if base is not None:
        if not isinstance(base, dict) or not isinstance(base.get("data"), str):
            raise ValueError("Invalid checkpoint")
        raw = base64.b64decode(base["data"], validate=True)
        numbers = np.frombuffer(raw, dtype="<f8")
        if (numbers.size != K + len(TRIANGLE[0]) or not np.isfinite(numbers).all()
                or np.any(abs(numbers[:K]) > model.circuit.limit)
                or np.any(abs(numbers[K:]) > 10.000001)):
            raise ValueError("Invalid weights")
        model.trials = integer(base.get("trial"), 0, 2**48)
        model.delta[:] = numbers[:K]
        model.cov[TRIANGLE] = numbers[K:]
        model.cov[TRIANGLE[::-1]] = numbers[K:]
        model.apply()
    # Only the displayed portion of an interrupted batch belongs to the run.
    for _ in range(integer(skip, 0, MAX_BATCH)):
        model.train()


def label(key, row):
    a, b = row["a"], row["b"]
    question, detail = {
        "add": (f"{a} + {b}", ""), "sub": (f"{a} − {b}", ""),
        "mul": (f"{a} × {b}", ""),
        "diff": (f"f(x) = {a}x²", f"Find f′({b})"),
        "area": (f"∫ {a}x dx", f"From 0 to {b}"),
    }[key]
    return dict(**row, id=10*a+b, question=question, detail=detail, name=NAMES[key])


def activity(model, frames):
    # Charts and posture use full precision. Only the dot brightness is quantized.
    values = np.abs(frames[1:])
    internal = model.circuit.internal.astype(bool)
    inputs = values[:, ~internal].mean(axis=1)
    rates = values[:, internal].mean(axis=1)
    odd = internal.copy()
    odd[::2] = False
    left = values[:, odd].sum(axis=1)
    right = values[:, internal & ~odd].sum(axis=1)
    return dict(cells=encode(np.rint(255*values).astype("u1")),
                traces=[inputs.tolist(), rates.tolist()],
                drive=np.minimum(1., 12*rates).tolist(),
                balance=((left-right)/(left+right+1e-8)).tolist())


def evaluate(model):
    score = model.evaluate()
    score["rows"] = [label(model.lesson, row) for row in score["rows"]]
    score.update(total=len(score["rows"]), percent=score["hits"] * 5)
    return score


def details(model):
    c = model.circuit
    return [dict(src=int(c.src[i]), dest=int(c.dst[i]), j=int(j),
                 initial=float(c.base[j]), current=float(model.matrix.data[j]),
                 delta=float(model.delta[i])) for i, j in enumerate(c.idx)]


def run(body):
    if not isinstance(body, dict):
        raise ValueError("Invalid request")
    key, wiring = body.get("lesson"), body.get("wiring")
    seed = body.get("seed", SEEDS[0])
    if (not isinstance(key, str) or key not in LESSONS or wiring not in ("fly", "shuffle")
            or type(seed) is not int or seed not in SEEDS):
        raise ValueError("Unknown lesson, split or wiring")
    action = body.get("action", "sync")
    shuffle = 109 + SEEDS.index(seed) if wiring == "shuffle" else None
    model = Session(circuit(shuffle), key, seed)
    if action != "load":
        resume(model, body.get("base"), body.get("skip", 0))
    if action == "download":
        return download(model)
    if action == "export":
        return dict(weights=model.delta.tolist(), cov=model.cov.ravel().tolist(),
                    connections=details(model), test=evaluate(model), trainingIds=model.train_ids)
    if action == "weights":
        return dict(connections=details(model))
    if action == "probe":
        pair = integer(body.get("pair"), 0, 99)
        row, _, frames = model.predict(pair, trace=True)
        return dict(row=label(key, row), sample=activity(model, frames),
                    held=pair in model.test_ids)
    if action not in ("sync", "load", "advance"):
        raise ValueError("Unknown operation")

    history, recent, batch = [], [], []
    if action == "load":
        if shuffle is not None:
            raise ValueError("The preset uses FlyWire wiring")
        for i in range(240):
            if i % 20 == 0:
                score = evaluate(model)
                history.append(dict(trial=i, percent=score["percent"]))
            row = model.train()
            if i >= 200:
                recent.insert(0, label(key, row))
    elif action == "advance":
        count = integer(body.get("count"), 1, MAX_BATCH)
        for _ in range(count):
            row = label(key, model.train())
            batch.append(dict(row=row, sample=activity(model, model.last_frames),
                              changed=int(np.count_nonzero(abs(model.delta) > 1e-12))))
    result = dict(base=checkpoint(model), exam=evaluate(model), batch=batch,
                  changed=int(np.count_nonzero(abs(model.delta) > 1e-12)))
    if action != "advance":
        row, _, frames = model.predict(model.next_pair(), trace=True)
        result.update(preview=dict(row=label(key, row), sample=activity(model, frames)),
                      history=history, recent=recent)
    return result


def download(model):
    filename = f"flymath-{model.lesson}-{model.seed}-{model.trials}.npz"
    return Response(serialize(model), mimetype="application/octet-stream",
                    headers={"Content-Disposition": f"attachment; filename={filename}"})


@app.post("/api/index")
@app.post("/")
def train():
    try:
        with np.errstate(over="raise", invalid="raise", divide="raise"):
            return run(request.get_json())
    except (ValueError, ArithmeticError):
        return {"error": "Invalid run or checkpoint. Reset this lesson to start again."}, 400


@app.get("/")
@app.get("/api")
@app.get("/api/index")
def home():
    seed = request.args.get("seed", SEEDS[0], type=int)
    if seed not in SEEDS:
        seed = SEEDS[0]
    key = request.args.get("lesson")
    if key not in NAMES:
        key = None
    wiring = "shuffle" if request.args.get("wiring") == "shuffled" else "fly"
    if request.args.get("action") == "download":
        model = Session(circuit(109 + SEEDS.index(seed) if wiring == "shuffle" else None),
                        key or "mul", seed)
        for _ in range(min(240, request.args.get("trials", 80, type=int))):
            model.train()
        return download(model)
    c = circuit(None)
    return render_template("lab.html", config=dict(
        lessons=NAMES, seed=seed, seeds=SEEDS, lesson=key, wiring=wiring,
        positions=c.positions.ravel().tolist(), mask=c.internal.tolist()))
