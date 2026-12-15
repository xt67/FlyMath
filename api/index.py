"""Public stateless FlyMath lab. Only the training recipe travels in the URL."""
import os
from functools import lru_cache

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"

import numpy as np
from flask import Flask, Response, render_template, request

from lab.model import Circuit, LESSONS, ROOT, SEEDS, Session
from lab.storage import restore, serialize

app = Flask(__name__, template_folder=str(ROOT / "templates"), static_folder=None)
LIMIT = 240


@lru_cache(maxsize=6)
def circuit(shuffle):
    return Circuit(shuffle)


@lru_cache(maxsize=100)
def experiment(key, seed, shuffle, trials):
    """Cache immutable snapshots only. Every visitor can reproduce a run from zero."""
    model = Session(circuit(shuffle), key, seed)
    history = [(0, model.evaluate()["hits"])]
    for i in range(1, trials+1):
        model.train()
        if i % 20 == 0 or i == trials:
            history.append((i, model.evaluate()["hits"]))
    return serialize(model), history


def number(name, default, low, high):
    return min(high, max(low, request.args.get(name, default, type=int)))


def projection(c, states, side):
    """Orthographic view with edges sampled from the actual network."""
    x, y, z = c.positions.T
    horizontal, vertical = (y, z) if side else (x, .82*y + .57*z)
    def pixels(v, length):
        return np.rint(16 + (length-32)*(v-v.min()) / np.ptp(v)).astype(int)
    px, py = pixels(horizontal, 760), pixels(vertical, 352)
    points = [f"{i} {j}" for i, j in zip(px, py)]
    def edges(ids):
        return " ".join(f"M{points[c.source[j]]}L{points[c.target[j]]}" for j in ids)
    sampled = np.argsort(-abs(c.base), kind="stable")[:1800]
    layers = []
    colors = ["#6b948d", "#40bda2", "#61e9bd", "#cbff9e",
              "#c69274", "#ff9867", "#ffcd87"]
    for state in states[1:]:
        strength = np.digitize(abs(state), [.008, .08, .42])
        group = np.where((state < 0) & (strength > 0), strength+3, strength)
        layers.append([(color, [1.8, 2.7, 3.6, 4.7, 2.7, 3.6, 4.7][i],
                        "".join(f"M{points[j]}h.1" for j in np.flatnonzero(group == i)))
                       for i, color in enumerate(colors)])
    return edges(sampled), edges(c.idx), layers


@app.get("/")
@app.get("/api/index")
@app.get("/api")
def home():
    key = request.args.get("lesson", "mul")
    if key not in LESSONS:
        key = "mul"
    seed = request.args.get("seed", SEEDS[0], type=int)
    if seed not in SEEDS:
        seed = SEEDS[0]
    control = request.args.get("wiring") == "shuffled"
    shuffle = 109 + SEEDS.index(seed) if control else None
    a, b = number("a", 3, 0, 9), number("b", 6, 0, 9)
    trials = number("trials", 80, 0, LIMIT)
    action = request.args.get("action")
    if action == "reset":
        trials = 0
    elif action == "step":
        trials = min(LIMIT, trials+1)
    elif action == "train":
        trials = min(LIMIT, trials+80)
    elif action == "finish":
        trials = LIMIT
    data, history = experiment(key, seed, shuffle, trials)
    if action == "download":
        return Response(data, mimetype="application/octet-stream", headers={
            "Content-Disposition": f"attachment; filename=flymath-{key}-{seed}-{trials}.npz"})
    c = circuit(shuffle)
    model = restore(data, circuit=c)
    score = model.evaluate()
    pair = 10*a+b
    prediction, _, frames = model.predict(pair, trace=True)
    side = request.args.get("view") == "side"
    edges, trained, layers = projection(c, frames, side)
    symbols = {"add": f"{a} + {b}", "sub": f"{a} − {b}", "mul": f"{a} × {b}",
               "diff": f"f(x) = {a}x², f′({b})", "area": f"∫₀{'⁰¹²³⁴⁵⁶⁷⁸⁹'[b]} {a}x dx"}
    curve = " ".join(f"{t*2},{90-4*h}" for t, h in history)
    return render_template("lab.html", key=key, trials=trials, limit=LIMIT,
                           score=score, lessons=LESSONS, seed=seed, seeds=SEEDS,
                           control=control, a=a, b=b, pred=prediction, side=side,
                           held=pair in model.test_ids, equation=symbols[key],
                           edges=edges, trained=trained, layers=layers, curve=curve,
                           changed=int(np.count_nonzero(model.delta)), history=history)
