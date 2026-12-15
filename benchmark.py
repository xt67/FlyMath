"""Retrain every split and control, then compare to the published results."""
import argparse
import json
from pathlib import Path
from lab.model import Circuit, DATA, Session


def benchmark(backend="scipy", first=False):
    reference = json.loads((DATA / "benchmark.json").read_text())
    circuits, results = {}, []
    for expected in reference:
        if first and expected["seed"] != 9139:
            continue
        shuffle = expected["shuffleSeed"]
        if shuffle not in circuits:
            circuits[shuffle] = Circuit(shuffle)
        model = Session(circuits[shuffle], expected["key"], expected["seed"], backend)
        before = model.evaluate()
        for _ in range(expected["trials"]):
            model.train()
        after = model.evaluate()
        result = dict(seed=model.seed, control=shuffle is not None, shuffleSeed=shuffle,
                      key=model.lesson, trials=model.trials, test=model.test_ids,
                      baselineMAE=before["mae"], hits=after["hits"], mae=after["mae"])
        results.append(result)
        print(model.seed, shuffle, model.lesson, after["hits"], after["mae"],
              "OK" if result == expected else "MISMATCH", flush=True)
    return results, [r for r in reference if not first or r["seed"] == 9139]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backend", choices=["scipy", "cpu", "cuda"], default="scipy")
    parser.add_argument("--first", action="store_true", help="Only run split 9139")
    parser.add_argument("--output", type=Path, default=Path("python-results.json"))
    args = parser.parse_args()
    results, expected = benchmark(args.backend, args.first)
    args.output.write_text(json.dumps(results, indent=2) + "\n")
    if results != expected:
        raise SystemExit("Mismatch against data/benchmark.json")
    print(f"Matched all {len(results)} reference runs.")
