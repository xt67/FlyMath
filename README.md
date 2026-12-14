# FlyMath

An offline 3D classroom that trains a numerical predictor on simulated activity from a fruit fly neural circuit. Built with JavaScript and Three.js. No server, external service, package install or GPU training required.

## Try it

Open **index.html** in a modern desktop browser. Keep the vendor and data directories beside it. Drag the scene to orbit the camera. Without WebGL the same experiment runs with a fixed view.

1. Select a lesson. **Step** shows a guess made before updating the predictor. **Start training** runs continuously at a target of 1, 4, 16 or 64 trials per second. **Run 80 trials** advances by one complete pass and pauses.
2. Use **Review test** to inspect all 20 held-out answers. **View log** shows the last 40 training predictions. Test accuracy updates every five trials and when paused.
3. Select **Shuffled** under Wiring and repeat the same trial count. For a fair comparison, reset each run first. Reset affects only the selected lesson and wiring.
4. **Export** downloads a JSON snapshot of the selected run including weights, covariance, recent trials and test scores. The app automatically restores progress in the same browser when local storage is available. Some browsers restrict storage for local files. Moving the page or switching origins can start a fresh session. There is no JSON import UI.

## What the fly is doing

The insect, desk and screen are original procedural 3D artwork. The movement is illustrative. Numeric inputs go directly into the simulator. The fly does not read the lesson board or watch a video. No living animal is involved.

- The circuit is a 1,997-cell subset of the FlyWire v783 adult female Drosophila connectome, with 86,137 directed connections. See [data credits](DATA.md).
- An artificial encoder sends the two digit magnitudes to 341 input cells grouped by channel. The remaining channels provide constant drive. Each pair runs through 12 deterministic firing-rate updates from rest, with external drive on for the first eight steps. The simulation caches these states.
- The point cloud projects measured cell positions into two dimensions. Brightness follows step 8. Lines show mean absolute activation across each population at each step, with a shared scale per problem.
- At steps 3 and 9, internal cell rates are pooled into 32 signed sums. Their squares and a constant give 65 features. A separate recursive least-squares predictor per lesson learns from supervised numeric error. The circuit weights stay fixed. This is a regression experiment, not reinforcement learning.
- Control runs permute target IDs across edges while preserving incoming and outgoing degree counts and the original source weights. This can create repeated edges or self-loops.
- Inputs are ordered pairs of digits 0 through 9. A deterministic split holds out ten unordered pairs in both orders. Training visits each of the other 80 ordered pairs once per shuffled pass. The evaluator never updates weights. Predictions round to integers except for integrals, which round to half units. Mean error is mean absolute error after rounding.

## Reproduce the first pass

Run `node tests/lab.test.js` with Node 20 or newer. No npm installation is needed. This runs the engine benchmark and a smoke test of the actual Three.js scene graph and controls with mocked browser interfaces. It does not test GPU rendering or CSS layout.

| Lesson | Target | FlyWire correct | Shuffled correct |
|---|---|---:|---:|
| Addition | a + b | 20/20 | 20/20 |
| Subtraction | a − b | 20/20 | 20/20 |
| Multiplication | ab | 20/20 | 20/20 |
| Derivative of ax² at b | 2ab | 20/20 | 20/20 |
| Integral of ax from 0 to b | ab²/2 | 8/20 | 11/20 |

These are exploratory results on one small fixed split used during development. The shuffled control matches or beats the fly circuit here. The derivative problem is scaled multiplication. Neither the numbers nor the display establish symbolic reasoning or a biological ability to learn calculus. A future study should use multiple independent splits, raw-input baselines and a locked final evaluation set.

## Files

- `engine.js` handles the circuit, learning rule and trial selection.
- `scene.js` creates and animates the 3D classroom.
- `app.js`, `index.html` and `style.css` implement controls, plots and persistence.
- `data/` holds the attributed circuit and software-rendered fallback.
- `vendor/` contains the pinned Three.js build and its license.
- `build.cjs` creates a standalone file with `node build.cjs` in the project root.

