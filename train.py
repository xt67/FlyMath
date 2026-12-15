"""Run FlyMath without opening a browser."""
import argparse
from pathlib import Path

from lab import storage
from lab.model import LESSONS, SEEDS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", default="baseline")
    parser.add_argument("--lesson", choices=LESSONS)
    parser.add_argument("--seed", type=int, choices=SEEDS)
    parser.add_argument("--shuffled", action="store_true", default=None)
    parser.add_argument("--trials", type=int, default=240, help="Additional trials")
    parser.add_argument("--backend", choices=["scipy", "cpu", "cuda"], default="scipy")
    parser.add_argument("--resume", type=Path, help="Import an NPZ into a new run")
    parser.add_argument("--export", type=Path)
    parser.add_argument("--pause", action="store_true")
    parser.add_argument("--worker", help=argparse.SUPPRESS)
    parser.add_argument("--delay", type=float, default=0, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.worker:
        storage.work(args.run, args.worker, args.delay)
        return
    if args.pause:
        storage.stop(args.run)
        return
    if not args.run.strip() or args.trials < 1:
        parser.error("Provide a run name and a positive number of trials")
    if args.run not in storage.names():
        data = args.resume.read_bytes() if args.resume else None
        saved = storage.restore(data) if data else None
        storage.create(args.run, args.lesson or (saved.lesson if saved else "add"),
                       args.seed if args.seed is not None else (saved.seed if saved else 9139),
                       args.shuffled or (saved is not None and saved.circuit.shuffle_seed is not None),
                       data)
    elif args.resume:
        parser.error("Import requires an unused run name")
    row, _ = storage.snapshot(args.run)
    if ((args.lesson and args.lesson != row["lesson"]) or
            (args.seed is not None and args.seed != row["seed"]) or
            (args.shuffled and row["shuffle"] is None)):
        parser.error("Configuration differs from the saved run. Choose another --run.")
    token = storage.claim(args.run, args.trials, args.backend)
    storage.work(args.run, token)
    row, history = storage.snapshot(args.run)
    if args.export:
        args.export.write_bytes(row["state"])
    print(f"{args.run} | {row['lesson']} | {row['trial']} trials | "
          f"{history[-1]['hits']}/20 held out | MAE {history[-1]['mae']:.3f}")


if __name__ == "__main__":
    main()
