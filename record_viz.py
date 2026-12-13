"""Record one run of every algorithm for the visualizer.

Run:  python record_viz.py
Writes visualizer/data.js, which visualizer/index.html replays.

For each instance and algorithm (seed 1, same start population for all five), it saves
at ~180 checkpoints between the first and the last evaluation:
  - the best tour found so far and its length,
  - where the 30 tours of the population sit in "tour space" (2D, shared axes),
  - how different the tours of the population are from each other (diversity).
"""

import os
os.environ["TQDM_DISABLE"] = "1"

import json
import pickle
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np
from mealpy import FloatVar, Problem

from main import ALGORITHMS, INSTANCES, MAX_FE, POP_SIZE
from tsp import decode, load_tsp, tour_length

SEED = 1
FRAMES = 180
OUT = Path("visualizer/data.js")


def checkpoints():
    """Evaluation counts to snapshot: dense early (things change fast), sparse late."""
    points = np.unique(np.geomspace(POP_SIZE, MAX_FE, FRAMES).astype(int))
    return points.tolist()


def edge_vector(tour, n):
    """A tour as a 0/1 vector over all city pairs: 1 if the tour uses that edge."""
    v = np.zeros((n, n), dtype=np.float32)
    nxt = np.roll(tour, -1)
    v[tour, nxt] = 1
    v[nxt, tour] = 1
    return v[np.triu_indices(n, 1)]


def diversity(tours, n):
    """Mean share of edges that two population tours do NOT have in common (0 = all identical)."""
    vecs = np.array([edge_vector(t, n) for t in tours])
    shared = vecs @ vecs.T / n                     # fraction of common edges for every pair
    upper = shared[np.triu_indices(len(tours), 1)]
    return float(1 - upper.mean())


def record_run(algorithm, distances, start_population, marks):
    """Run one algorithm and capture snapshots at the evaluation counts in `marks`."""
    n = len(distances)
    state = {"evals": 0, "best": np.inf, "tour": None}
    best_at, pop_at = {}, {}

    def fitness(position):
        tour = decode(position)
        length = tour_length(tour, distances)
        if state["evals"] < MAX_FE:
            state["evals"] += 1
            if length < state["best"]:
                state["best"], state["tour"] = length, tour
            if state["evals"] in marks:
                best_at[state["evals"]] = (int(state["best"]), state["tour"].tolist())
        return length

    class Recorded(algorithm):
        """Same algorithm, plus a copy of the population at the end of every epoch."""
        def track_optimize_step(self, pop=None, epoch=None, runtime=None):
            super().track_optimize_step(pop, epoch, runtime)
            tours = [decode(agent.solution) for agent in self.pop]
            for m in marks:
                if m <= state["evals"] and m not in pop_at:
                    pop_at[m] = tours

    problem = Problem(bounds=FloatVar(lb=[0.0] * n, ub=[1.0] * n),
                      obj_func=fitness, minmax="min", log_to=None)
    model = Recorded(epoch=100_000, pop_size=POP_SIZE)
    model.solve(problem, seed=SEED, termination={"max_fe": MAX_FE},
                starting_solutions=[p.copy() for p in start_population])

    # The first marks fall inside the initial population, before any epoch ends
    first_pop = [decode(p) for p in start_population]
    order = sorted(marks)
    return [best_at[m] for m in order], [pop_at.get(m, first_pop) for m in order]


def project(all_pops, n):
    """PCA of the population tours (as edge vectors) onto 2 shared axes, scaled to [-1, 1]."""
    flat = [t for frames in all_pops.values() for pop in frames for t in pop]
    rng = np.random.default_rng(0)
    sample = rng.choice(len(flat), size=min(2500, len(flat)), replace=False)
    X = np.array([edge_vector(flat[i], n) for i in sample])
    mean = X.mean(axis=0)
    _, _, vt = np.linalg.svd(X - mean, full_matrices=False)
    axes = vt[:2].T

    projected = {}
    for algo, frames in all_pops.items():
        projected[algo] = [[(edge_vector(t, n) - mean) @ axes for t in pop] for pop in frames]
    scale = max(np.abs(np.array(p)).max() for frames in projected.values() for p in frames)
    return {algo: [[[round(float(x / scale), 3), round(float(y / scale), 3)] for x, y in pop]
                   for pop in frames] for algo, frames in projected.items()}


CACHE = Path("visualizer/.cache")


def job(name, algo):
    """One algorithm on one instance, cached: a finished run is never repeated."""
    cached = CACHE / f"{name}_{algo}.pkl"
    if cached.exists():
        return pickle.loads(cached.read_bytes())
    result = run_job(name, algo)
    CACHE.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(pickle.dumps(result))
    return result


def run_job(name, algo):
    """All five algorithms get the same start population."""
    coords, distances = load_tsp(f"data/{name}.tsp")
    n = len(coords)
    rng = np.random.default_rng(SEED)
    start_population = [rng.random(n) for _ in range(POP_SIZE)]
    best, pop = record_run(ALGORITHMS[algo], distances, start_population, set(checkpoints()))
    run = {"length": [b[0] for b in best], "tour": [b[1] for b in best],
           "diversity": [round(diversity(p, n), 4) for p in pop]}
    return name, algo, run, pop


def main():
    marks = checkpoints()
    data = {"maxFE": MAX_FE, "popSize": POP_SIZE, "seed": SEED, "evals": marks,
            "algorithms": list(ALGORITHMS), "instances": {}}

    # The 15 runs are independent, so they run in parallel
    results = {name: {} for name in INSTANCES}
    with ProcessPoolExecutor() as pool:
        futures = [pool.submit(job, name, algo) for name in INSTANCES for algo in ALGORITHMS]
        for f in as_completed(futures):
            name, algo, run, pop = f.result()
            results[name][algo] = (run, pop)
            print(f"{name} {algo}: final length {run['length'][-1]}", flush=True)

    for name, optimum in INSTANCES.items():
        coords, _ = load_tsp(f"data/{name}.tsp")
        n = len(coords)
        runs = {algo: results[name][algo][0] for algo in ALGORITHMS}
        pops = {algo: results[name][algo][1] for algo in ALGORITHMS}
        positions = project(pops, n)
        for algo in ALGORITHMS:
            runs[algo]["population"] = positions[algo]

        data["instances"][name] = {"optimum": optimum, "cities": coords.round(1).tolist(), "runs": runs}

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("window.VIZ_DATA = " + json.dumps(data, separators=(",", ":")) + ";\n")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
