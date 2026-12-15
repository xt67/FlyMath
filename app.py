"""Local dashboard. Launch with python -m streamlit run app.py."""
import importlib.util
import json
import os
import subprocess
import sys
import threading
import time

import numpy as np
import streamlit as st

from lab import storage
from lab.model import Circuit, LESSONS, ROOT, SEEDS
from lab.visuals import CORAL, MINT, curve, network

st.set_page_config(page_title="FlyMath · Circuit lab", page_icon="🪰", layout="wide")


@st.cache_resource(max_entries=6)
def wiring(shuffle):
    return Circuit(shuffle)


def launch(name, count, backend, delay):
    token = storage.claim(name, count, backend)
    runtime = sys.executable if backend == "scipy" else os.getenv("FLYMATH_TORCH_PYTHON", sys.executable)
    try:
        with (storage.DB.parent / "worker.log").open("ab") as log:
            process = subprocess.Popen(
                [runtime, str(ROOT / "train.py"), "--worker", token, "--run", name,
                 "--delay", str(delay)], cwd=ROOT, stdin=subprocess.DEVNULL,
                stdout=log, stderr=log, env={**os.environ, "FLYMATH_DB": str(storage.DB)},
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                start_new_session=os.name != "nt")
            threading.Thread(target=process.wait, daemon=True).start()
    except OSError:
        storage.stop(name, token, "Worker failed to start")
        raise


with st.sidebar:
    st.title("FlyMath")
    st.caption("COMPUTATIONAL NEUROSCIENCE")
    runs = storage.names()
    if not runs:
        storage.create("Addition 01", "add", 9139)
        runs = storage.names()
    if "next_run" in st.session_state:
        st.session_state["active"] = st.session_state.pop("next_run")
    name = st.selectbox("Saved experiment", runs, key="active")
    with st.expander("New experiment"):
        with st.form("create"):
            title = st.text_input("Run name", max_chars=60)
            lesson = st.selectbox("Lesson", list(LESSONS), format_func=lambda k: LESSONS[k][0])
            seed = st.selectbox("Split seed", SEEDS)
            control = st.checkbox("Shuffle destinations")
            pretrain = st.checkbox("Train for 240 trials on creation")
            if st.form_submit_button("Create run", width="stretch"):
                if not title.strip() or title.strip() in runs or not title.strip()[0].isalnum():
                    st.error("Choose a unique name starting with a letter or number.")
                else:
                    storage.create(title.strip(), lesson, seed, control)
                    if pretrain:
                        launch(title.strip(), 240, "scipy", 0)
                    st.session_state["next_run"] = title.strip()
                    st.rerun()
    snapshot, _ = storage.snapshot(name)
    active = bool(snapshot["owner"])
    st.divider()
    st.subheader("Training")
    engines = {"scipy": "SciPy · CPU"}
    if os.getenv("FLYMATH_TORCH_PYTHON") or importlib.util.find_spec("torch"):
        engines.update(cpu="PyTorch · CPU", cuda="PyTorch · CUDA")
    backend = st.selectbox("Engine", list(engines), format_func=engines.get, disabled=active)
    count = st.number_input("Additional trials", 1, 1000000, 240, disabled=active)
    slow = st.toggle("Watch each checkpoint", value=True, disabled=active,
                     help="Pause between batches of 20 so you can see the learning curve.")
    if active:
        if st.button("Pause training", type="primary", width="stretch"):
            storage.stop(name, snapshot["owner"])
            st.rerun()
    else:
        train = st.button("Start training" if not snapshot["trial"] else "Resume training",
                          type="primary", width="stretch")
        step = st.button("Step one trial", width="stretch")
        if train or step:
            launch(name, 1 if step else count, backend, .95 if slow else 0)
            st.rerun()
    st.caption("The worker saves every 20 trials and at completion. Closing this tab leaves it running.")
    st.download_button("Download checkpoint", snapshot["state"], file_name="flymath.npz",
                       disabled=active, width="stretch")
    st.divider()
    st.caption("FlyWire v783 · 1,997 neurons · 86,137 connections. Activity and learning are simulated.")
    st.markdown("[Data and credits](https://github.com/xt67/FlyMath/blob/main/DATA.md)")

c = wiring(snapshot["shuffle"])
is_control = snapshot["shuffle"] is not None
st.caption(f"{'SHUFFLED CONTROL' if is_control else 'FLYWIRE V783'}   /   SPLIT {snapshot['seed']}   /   {name}")
st.header(LESSONS[snapshot["lesson"]][0])
left, right, options = st.columns([1, 1, 3])
a = left.number_input("Input a", 0, 9, 3)
b = right.number_input("Input b", 0, 9, 6)
follow = options.toggle("Follow latest training pair", value=False)
options.caption("Use a fixed pair to see how its prediction changes as the circuit learns.")


@st.fragment(run_every=1.0 if active else None)
def monitor():
    run, history = storage.snapshot(name)
    if bool(run["owner"]) != active:
        st.rerun()
    model = storage.restore(run["state"], circuit=c)
    recent = json.loads(run["last"])
    pair = 10*a + b
    if follow and recent:
        pair = 10*recent[0]["a"] + recent[0]["b"]
    row, _, frames = model.predict(pair, trace=True)
    last = history[-1]
    if active:
        st.progress(run["trial"] / run["goal"], text=f"Training · {run['trial']:,} of {run['goal']:,} trials")
        if time.time() - run["updated"] > 60:
            st.warning("No recent checkpoint. Pause and resume if the worker has stopped.")
    elif run["message"].startswith(("Stopped", "Worker")):
        st.error(run["message"])
    stats = st.columns(4)
    stats[0].metric("Completed trials", f"{run['trial']:,}")
    stats[1].metric("Held-out accuracy", f"{5*last['hits']}%")
    stats[2].metric("Mean absolute error", f"{last['mae']:.3f}")
    stats[3].metric("Changed weights", f"{np.count_nonzero(model.delta)} / 96")
    simulation, review, weights, log = st.tabs(["Circuit activity", "Test pairs", "Synapses", "Training log"])
    with simulation:
        view, charts = st.columns([1.6, 1])
        with view.container(border=True):
            x, y = divmod(pair, 10)
            question = dict(add=f"{x} + {y}", sub=f"{x} − {y}", mul=f"{x} × {y}",
                            diff=f"d/dx ({x}x²) at {y}", area=f"Integral of {x}x from 0 to {y}")[model.lesson]
            st.subheader(f"{question}  →  {row['guess']:g}")
            split = "Held out" if pair in model.test_ids else "Training pair"
            st.caption(f"{split}   ·   Raw output {row['raw']:.4f}   ·   Target {row['answer']:g}")
            scene = st.empty()
            play, scrub = st.columns([1, 3])
            animate = play.button("Play", disabled=active, key="play")
            frame = scrub.slider("Simulation step", 1, 12, 9, label_visibility="collapsed")
            if animate:
                for t in range(1, 13):
                    scene.plotly_chart(network(c, frames, t), theme=None, key=f"step-{t}",
                                       config={"displayModeBar": False})
                    time.sleep(.32)
            scene.plotly_chart(network(c, frames, frame), theme=None, key="circuit",
                               config={"displaylogo": False, "scrollZoom": False})
            st.caption("Orange shows negative activity and mint shows positive activity. Lines mark 96 trainable edges. The readout uses step 9 of 12.")
        with charts.container(border=True):
            st.markdown("**Correct answers on 20 test pairs**")
            st.plotly_chart(curve(history, "hits", MINT), theme=None,
                            config={"displayModeBar": False}, key="hits")
            st.markdown("**Training loss**")
            if len(history) == 1:
                st.info("Start training to record the first batch.")
            else:
                st.plotly_chart(curve(history, "loss", CORAL), theme=None,
                                config={"displayModeBar": False}, key="loss")
            st.caption("Loss is the mean squared error before rounding over the latest batch. Test scores use rounded predictions.")
        st.caption("Each playback recomputes the selected pair from rest using the current weights. Pause training for uninterrupted playback.")
    with review:
        st.caption("These 20 ordered pairs stay out of training, including their reversals.")
        st.dataframe(model.evaluate()["rows"], hide_index=True, width="stretch")
    with weights:
        st.caption("Each change is limited to 80% of the original absolute weight. Signs and connectivity stay fixed.")
        st.dataframe(dict(source=c.src, destination=c.dst, original=c.base[c.idx],
                          current=model.matrix.data[c.idx], change=model.delta,
                          limit=c.limit), hide_index=True, width="stretch")
    with log:
        st.caption(f"{run['message']} · {run['backend']} · Last 40 predictions before feedback")
        if recent:
            st.dataframe(recent, hide_index=True, width="stretch")
        st.caption("Last 500 checkpoints")
        st.dataframe(history[::-1], hide_index=True, width="stretch")


monitor()
