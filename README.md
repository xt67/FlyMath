# FlyMath

**[Open the live Python lab](https://fruit-fly-brain.vercel.app)** · [Data credits](DATA.md)

The 3D classroom uses the original Three.js scene and controls. A Python Flask service runs the same SciPy model as the local trainer. Select **Step** for one prediction, **Run 80 trials** for one pass or **Start training** for continuous playback at 1×, 2×, 4× or 16×. Drag the scene to orbit. **Try a pair** tests inputs without changing the weights. **Load trained model** computes the 240-trial FlyWire checkpoint and lets you resume from there.

Python computes batches of up to 20 trials. The browser plays the returned frames, saves each lesson, wiring and split separately, and pauses in hidden tabs. Pausing mid-batch keeps only the displayed trials. Use **Export** for a JSON report or a Python checkpoint. Continue locally with `python train.py --run imported --resume your-file.npz --trials 80`. The web service keeps no user database.

Train a recurrent circuit on digit pairs and inspect what happens inside its 1,997 neurons. FlyMath uses 86,137 directed connections from a FlyWire v783 olfactory subgraph. Its inputs, neuron dynamics, output and supervised learning rule are mathematical models. This experiment does not demonstrate that a living fly can do arithmetic.

Python handles neural dynamics, learning, evaluation and checkpoints. Browser JavaScript handles interaction and rendering. Three.js is bundled under its [MIT license](public/vendor/three.LICENSE.txt). The separate Streamlit dashboard supports local GPU runs and background jobs. No Node installation or browser session is required for the command-line trainer.

## Run locally

Use Python 3.11–3.13. From the extracted project directory on Windows, run the following in PowerShell.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-local.txt
.\.venv\Scripts\python.exe -m streamlit run app.py
```

To launch the **original 3D classroom** locally, run `.\.venv\Scripts\python.exe -m flask --app api.index run` and open [127.0.0.1:5000](http://127.0.0.1:5000). With the environment activated, the command is `python -m flask --app api.index run`.

For the **local Streamlit dashboard**, run `python -m streamlit run app.py` in the active environment. Its default address is [127.0.0.1:8501](http://127.0.0.1:8501). This is a single-user lab. Keep its training controls private.

1. Choose **Start training** for 240 trials, or **Step one trial** to follow a single update. A worker saves every 20 trials and at completion. Closing the tab leaves that worker running while the host stays awake.
2. Pick two digits. **Play** shows the 12 computed activity states at the current checkpoint. Drag to orbit, or move the step slider. The 96 highlighted edges are the only ones the optimizer may change.
3. Under **Test pairs**, inspect every held-out result. **Synapses** shows original and adjusted weights. The loss chart uses the mean squared error of unrounded predictions in each training batch.
4. Create a second experiment with the same lesson, split and trial count. Enable **Shuffle destinations** to compare against a control. Shuffling preserves degrees but can introduce duplicate connections and self-loops.
5. **Pause training** keeps the last committed checkpoint. Resume adds the number of trials specified. After a host crash, pause any stale worker before resuming. Download the NPZ to move a run between machines.

## Train from a terminal

```bash
python train.py --run product --lesson mul --trials 240 --export product.npz
python train.py --run product --trials 80
python train.py --run control --lesson mul --shuffled --trials 240
python train.py --run imported --resume product.npz --trials 80
python train.py --run product --pause
```

Lessons are `add`, `sub`, `mul`, `diff` and `area`. The CLI and dashboard share `runs/lab.sqlite3`. Each run stores a model, optimizer covariance, latest 40 pre-update predictions and checkpoint metrics. The dashboard plots up to 500 checkpoints. NPZ files carry the model, optimizer state and trial position. Import into a new run to start a separate history.

The default SciPy engine uses an explicit backward pass. For optional autograd, install [PyTorch](https://pytorch.org/get-started/locally/) in an environment with NumPy and SciPy. Select `--backend cpu` or `--backend cuda` on a compatible GPU. If the PyTorch interpreter lives in a different environment, set `FLYMATH_TORCH_PYTHON` to its executable path before launching Streamlit. The PyTorch path computes the training forward pass and Jacobian through step 9. Evaluation, optimizer updates and full playback use NumPy and SciPy. The dashboard requires Streamlit 1.51 or newer.

## Reproduce the results

```bash
python -m unittest discover -s tests -v
python benchmark.py
python benchmark.py --backend cuda --output cuda-results.json
```

The last command is optional. Use `--first` for just split 9139. The benchmark retrains from scratch and exits with an error if the split, initial error, final correct count or mean absolute error differ from the [reference results](data/benchmark.json). The Python CPU and CUDA runs both matched all 50 reference records. Each engine ran 12,000 training trials.

| Lesson | Target | FlyWire | Shuffled |
|---|---|---:|---:|
| Addition | a + b | 100/100 | 100/100 |
| Subtraction | a − b | 100/100 | 100/100 |
| Multiplication | ab | 100/100 | 99/100 |
| Derivative of ax² at b | 2ab | 100/100 | 98/100 |
| Integral of ax from 0 to b | ab²/2 | 37/100 | 42/100 |

Each of five deterministic splits uses 80 training pairs for three passes and 20 held-out pairs. Both orders stay in the same partition. Pairs can repeat across splits. Inputs range from 0 to 9. The fixed readout rounds to integers, or half units for integration. Derivatives here reduce to scaled multiplication. The test measures interpolation within this domain. The strong shuffled results give no clear evidence of an advantage from fly wiring.

## How it learns

Each pair drives separate input groups for eight steps. A leaky tanh network starts at rest and produces 12 simulated activity states. At step 9 a fixed signed sum of target-cell activity is compared with the original circuit response to that pair. The gain is 1,024 times the lesson scale. The answer is only used after prediction.

Backpropagation through time computes the sensitivity of this readout to 48 input and 48 recurrent edges. A recursive Gauss–Newton update adjusts their strengths while preserving their signs and limiting each change to 80% of its original magnitude. This is a firing-rate model. It does not reproduce biological spiking, sensory perception or body movement.

See [data provenance and credits](DATA.md) for the separate FlyWire CC BY-NC 4.0 terms. The application code is [MIT licensed](LICENSE).
