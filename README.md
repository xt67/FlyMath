# FlyMath

[Open the live classroom](https://fruit-fly-brain.vercel.app) · [Training results](data/benchmark.json) · [Data and credits](DATA.md)

FlyMath trains a simulated circuit on arithmetic and two narrow calculus tasks. It uses 1,997 neurons and 86,137 directed connections from an olfactory subset of the adult female fruit fly connectome. The connectivity is based on anatomical data. The firing rates, numeric inputs, learning rule and movement mapping are computational models.

## Run the experiment

Open the live site or open index.html with the data and vendor folders alongside it. No package installation is required.

1. Pick a lesson and press **Step** to see one prediction, or **Start training** for continuous updates. **Run 80 trials** advances through one training pass at the selected speed. Drag the 3D scene to orbit. A fixed view is provided for devices without WebGL.
2. **Weights** shows the original and current strengths of the 96 trainable edges. **Review test** reports all 20 held-out answers. Accuracy refreshes every 20 trials and on pause or step.
3. **Load trained model** restores three passes of training for the selected FlyWire lesson and replaces that run after confirmation. Use **Resume** to continue. Reset clears only the current lesson and wiring combination.
4. Switch to **Shuffled** and compare at equal trial counts. This control permutes destinations, preserving edge counts and node degrees. It may introduce duplicate edges and self-loops. The 96 eligible edges are selected again on this graph.
5. **Export** downloads a JSON snapshot with weights, optimizer state, recent trials and test results. Progress stays in local browser storage when available. The simulation pauses in hidden tabs. Vercel serves the files and runs no background training.

## What learns

Two digit magnitudes drive separate groups of inputs directly. There is no video recognition. Each trial computes 12 fresh firing-rate states from rest, with drive applied for eight steps. At step 9 a fixed signed sum of target-cell activations is compared to the untrained circuit's response to the same stimulus. Only this reference scalar is cached per pair. The difference is multiplied by a fixed gain of 1,024 and the lesson's output scale. No correct answer enters the forward simulation.

The answer supplies supervised feedback after prediction. Backpropagation through time computes how the output depends on 96 existing edges with distinct internal targets, 48 from input neurons and 48 from other neurons. An online recursive Gauss–Newton update adjusts their strengths within 80% of the original magnitudes, preserving signs and topology. The decoder never trains. Each lesson has independent weights.

The dots use projected neuron positions. Brightness and traces follow computed activity over the 12 steps. The head and wings illustrate average internal activation and the difference between two index groups. The leg movement, physical body and motor pathways are not simulated biologically. Fast playback can skip visual frames. Before training, the display previews the next input.

## Reproduce the benchmark

Use Node 20 or newer. Run `node train.cjs` to regenerate data/trained.js and data/benchmark.json. Run `node tests/lab.test.js` for tests, including an independent finite difference check of the gradient. Run `node build.cjs` to generate an optional single-file FlyMath.html.

Five deterministic splits each use 80 training pairs, repeated for three shuffled passes, and 20 held-out pairs. Reversed pairs stay together. Both inputs range from 0 to 9. Training and testing use the same numeric domain. Rounding is to integers except for integrals, where it is to half units. The totals below include 100 predictions per cell across splits. Pairs can repeat across splits.

| Lesson | Target | FlyWire | Shuffled |
|---|---|---:|---:|
| Addition | a + b | 100/100 | 100/100 |
| Subtraction | a − b | 100/100 | 100/100 |
| Multiplication | ab | 100/100 | 99/100 |
| Derivative of ax² at b | 2ab | 100/100 | 98/100 |
| Integral of ax from 0 to b | ab²/2 | 37/100 | 42/100 |

The browser checkpoint uses split 9139. Its integral score is 8/20. The five-split comparison does not establish that fly wiring is superior. The derivative task is scaled multiplication. These experiments evaluate numeric interpolation, not symbolic calculus or the intelligence of a living fly.

Code is covered by the repository license. The FlyWire data have separate noncommercial terms. See [DATA.md](DATA.md) and [the Three.js license](vendor/three.LICENSE.txt).
