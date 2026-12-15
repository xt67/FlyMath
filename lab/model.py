"""Recurrent rate simulation of the FlyMath v783 olfactory subgraph."""
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
BLOB = "f1fa72b10cf40dcb1f061dc9a186681ab6dd7b04"
N, E, K = 1997, 86137, 96
SEEDS = (9139, 19421, 32801, 43933, 59801)
LESSONS = {
    "add": ("Addition", 18, lambda a, b: a + b),
    "sub": ("Subtraction", 9, lambda a, b: a - b),
    "mul": ("Multiplication", 81, lambda a, b: a * b),
    "diff": ("Derivative of ax² at b", 162, lambda a, b: 2 * a * b),
    "area": ("Integral of ax from 0 to b", 364.5, lambda a, b: a * b * b / 2),
}


def load_data():
    """Verify the upstream Git blob before interpreting the packed arrays."""
    raw = (DATA / "flywire.bin").read_bytes()
    positions = json.loads((DATA / "positions.json").read_text())
    blob = hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()
    if blob != BLOB:
        raise ValueError("Unexpected FlyWire data. Check the v783 source in DATA.md.")
    return raw, np.asarray(positions).reshape(N, 3)


def shuffled(items, seed):
    """Fisher-Yates with the original 32-bit generator for comparable splits."""
    result = list(items)
    for i in range(len(result) - 1, 0, -1):
        seed = (1664525 * seed + 1013904223) & 0xffffffff
        j = (seed * (i + 1)) >> 32
        result[i], result[j] = result[j], result[i]
    return result


def split(seed):
    pairs = [10*a + b for a in range(10) for b in range(a+1, 10)]
    test = [i for p in shuffled(pairs, seed)[:10] for i in (p, 10*(p % 10) + p//10)]
    return [i for i in range(100) if i not in test], test


class Circuit:
    def __init__(self, shuffle_seed=None):
        raw, self.positions = load_data()
        ptr = np.frombuffer(raw, "<i4", N+1)
        target = np.frombuffer(raw, "<i4", E, ptr.nbytes)
        self.base = np.frombuffer(raw, "<f4", E, ptr.nbytes + 4*E).astype(float)
        channels = np.frombuffer(raw, "<i2", N, ptr.nbytes + 8*E)
        self.internal = np.frombuffer(raw, "u1", N, len(raw)-N)
        self.source = np.repeat(np.arange(N), np.diff(ptr))
        self.shuffle_seed = shuffle_seed
        self.target = target.copy()
        if shuffle_seed is not None:
            self.target[:] = shuffled(target, shuffle_seed)
        self.idx = self.select_edges()
        self.src = self.source[self.idx]
        self.dst = self.target[self.idx]
        self.readout = np.zeros(N)
        self.readout[self.dst] = np.tile([-1024., 1024.], K//2)
        self.limit = .8 * abs(self.base[self.idx])
        self.inputs = np.zeros((100, N))
        a, b = np.divmod(np.arange(100), 10)
        for c in range(20):
            magnitude = (a if c < 10 else b) / 9
            self.inputs[:, channels == c] = magnitude[:, None] * (.15 + .085*(c % 10))
        self.inputs[:, channels >= 20] = .35
        self.ptr = ptr
        self.original = self.matrix()
        self.references = {}

    def matrix(self):
        # Retain edge order, including duplicate destinations in the control.
        return csr_matrix((self.base.copy(), self.target, self.ptr), shape=(N, N))

    def select_edges(self):
        order = np.argsort(-abs(self.base), kind="stable")
        seen, selected = set(), []
        for group in (0, 1):
            for j in order:
                dest = self.target[j]
                if (self.internal[self.source[j]] == group and
                        self.internal[dest] and dest not in seen):
                    seen.add(dest)
                    selected.append(j)
                    if len(selected) == (group+1)*K//2:
                        break
            if len(selected) != (group+1)*K//2:
                raise ValueError("Insufficient eligible synapses")
        return np.asarray(selected)

    def simulate(self, pair, matrix, steps=12):
        frames = np.zeros((steps+1, N))
        slopes = np.empty_like(frames)
        incoming = matrix.T
        for t in range(1, steps+1):
            drive = 1.6 * (incoming @ frames[t-1])
            if t <= 8:
                drive += self.inputs[pair]
            u = np.tanh(drive)
            frames[t] = .45 * frames[t-1] + .55 * u
            slopes[t] = .88 * (1 - u*u)
        return self.readout @ frames[9], frames, slopes

    def reference(self, pair):
        if pair not in self.references:
            self.references[pair] = self.simulate(pair, self.original, 9)[0]
        return self.references[pair]

    def gradient(self, matrix, frames, slopes):
        """Backpropagate the fixed step-nine readout through recurrent states."""
        adjoint = self.readout
        grad = np.zeros(K)
        for t in range(9, 1, -1):
            local = adjoint * slopes[t]
            grad += frames[t-1, self.src] * local[self.dst]
            if t > 2:
                adjoint = .45*adjoint + matrix @ local
        return grad


class Session:
    def __init__(self, circuit, lesson, seed=9139, backend="scipy"):
        self.circuit, self.lesson, self.seed = circuit, lesson, seed
        _, self.scale, self.answer = LESSONS[lesson]
        self.train_ids, self.test_ids = split(seed)
        self.matrix = circuit.matrix()
        self.delta = np.zeros(K)
        self.cov = np.eye(K) * 10
        self.trials = 0
        self.epoch = None
        self.autograd = None
        if backend != "scipy":
            from .autograd import TorchCircuit
            self.autograd = TorchCircuit(circuit, backend)

    def apply(self):
        c = self.circuit
        np.clip(self.delta, -c.limit, c.limit, out=self.delta)
        self.matrix.data[c.idx] = c.base[c.idx] + self.delta

    def next_pair(self):
        epoch, offset = divmod(self.trials, 80)
        if self.epoch != epoch:
            self.epoch = epoch
            self.order = shuffled(self.train_ids, 9187+epoch)
            if epoch == 0:
                i = self.order.index(11)
                self.order[0], self.order[i] = 11, self.order[0]
        return self.order[offset]

    def predict(self, pair, training=False, trace=False):
        if not 0 <= pair < 100:
            raise ValueError("Expected a digit pair from 00 to 99")
        c = self.circuit
        if training and self.autograd:
            value, grad = self.autograd.step(pair, self.delta)
            frames = None
        else:
            value, frames, slopes = c.simulate(pair, self.matrix, 12 if trace or training else 9)
            grad = c.gradient(self.matrix, frames, slopes) if training else None
        raw = float((value - c.reference(pair)) * self.scale)
        step = .5 if self.lesson == "area" else 1
        guess = math.floor(raw / step + .5) * step
        a, b = divmod(pair, 10)
        answer = self.answer(a, b)
        return dict(a=a, b=b, raw=raw, guess=guess, answer=answer,
                    correct=guess == answer), grad, frames

    def train(self):
        row, grad, self.last_frames = self.predict(self.next_pair(), training=True)
        # Recursive Gauss-Newton step with unit measurement variance.
        gain = np.einsum("ij,j->i", self.cov, grad)
        denom = 1 + gain @ grad
        if not np.isfinite(denom) or denom <= 0:
            raise FloatingPointError("Invalid optimizer state")
        self.delta += gain / denom * (row["answer"] - row["raw"]) / self.scale
        self.cov -= np.outer(gain, gain) / denom
        self.apply()
        self.trials += 1
        return dict(trial=self.trials, **row)

    def evaluate(self):
        rows = [self.predict(i)[0] for i in self.test_ids]
        hits = sum(row["correct"] for row in rows)
        mae = sum(abs(row["answer"] - row["guess"]) for row in rows) / len(rows)
        return dict(trial=self.trials, hits=hits, mae=mae, rows=rows)
