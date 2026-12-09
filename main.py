"""Compare five recent Mealpy algorithms on the Travelling Salesman Problem (TSP).

Run all instances:   python main.py
Run one instance:    python main.py berlin52
Output goes to the results/ folder (tables as CSV, figures as PNG).
"""

import os
os.environ["TQDM_DISABLE"] = "1"  # hide Mealpy's progress bar

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from mealpy import ESO, EVO, FLA, RIME, CoatiOA, FloatVar, Problem

import analysis
from tsp import decode, load_tsp, tour_length

# ------------------------------------------------------------------ settings
INSTANCES = {"eil51": 426, "berlin52": 7542, "kroA100": 21282}  # name: known optimal length
ALGORITHMS = {
    "ESO": ESO.OriginalESO,              # Electrical Storm Optimization, 2025
    "RIME": RIME.OriginalRIME,           # RIME optimization, 2023
    "EVO": EVO.OriginalEVO,              # Energy Valley Optimizer, 2023
    "FLA": FLA.OriginalFLA,              # Fick's Law Algorithm, 2023
    "CoatiOA": CoatiOA.OriginalCoatiOA,  # Coati Optimization Algorithm, 2023
}
RUNS = 30         # independent runs per algorithm, each with its own seed
POP_SIZE = 30     # number of solutions in the population
MAX_FE = 50_000   # fitness evaluations allowed per run (the same budget for every algorithm)
RESULTS = Path("results")


def run_once(algorithm, distances, seed, start_population):
    """Run one algorithm once. Return its best tour and its convergence curve."""
    curve = []         # curve[i] = best tour length found after i+1 evaluations
    best_tour = None

    def fitness(position):
        nonlocal best_tour  # lets this inner function update best_tour above
        tour = decode(position)
        length = tour_length(tour, distances)
        # Mealpy only stops at the end of an epoch, so it can go slightly over MAX_FE.
        # Evaluations after the budget are not counted, which keeps the comparison fair.
        if len(curve) < MAX_FE:
            if not curve or length < curve[-1]:
                best_tour = tour
                curve.append(length)
            else:
                curve.append(curve[-1])
        return length

    n_cities = len(distances)
    problem = Problem(bounds=FloatVar(lb=[0.0] * n_cities, ub=[1.0] * n_cities),
                      obj_func=fitness, minmax="min", log_to=None)
    model = algorithm(epoch=100_000, pop_size=POP_SIZE)  # huge epoch count, so MAX_FE is what stops it
    model.solve(problem, seed=seed, termination={"max_fe": MAX_FE},
                starting_solutions=[p.copy() for p in start_population])
    return best_tour, np.array(curve)


def run_instance(name, coords, distances):
    """Run every algorithm RUNS times on one instance."""
    lengths = {algo: [] for algo in ALGORITHMS}   # final length of every run
    curves = {algo: [] for algo in ALGORITHMS}    # convergence curve of every run
    best = (np.inf, None, None)                   # best tour of the whole experiment: (length, algorithm, tour)

    for seed in range(1, RUNS + 1):
        # All five algorithms start from the same random population in this run
        rng = np.random.default_rng(seed)
        start_population = [rng.random(len(coords)) for _ in range(POP_SIZE)]

        for algo, algorithm in ALGORITHMS.items():
            tour, curve = run_once(algorithm, distances, seed, start_population)
            lengths[algo].append(curve[-1])
            curves[algo].append(curve)
            if curve[-1] < best[0]:
                best = (curve[-1], algo, tour)
        print(f"{name}: run {seed}/{RUNS} done", flush=True)

    lengths = pd.DataFrame(lengths, index=pd.Index(range(1, RUNS + 1), name="seed"))
    return lengths, curves, best


def save_results(name, optimum, coords, lengths, curves, best):
    summary = analysis.summary_table(lengths, optimum)
    tests = analysis.wilcoxon_table(lengths)
    best_length, best_algo, best_tour = best

    lengths.to_csv(RESULTS / f"{name}_runs.csv")
    summary.to_csv(RESULTS / f"{name}_summary.csv")
    tests.to_csv(RESULTS / f"{name}_wilcoxon.csv", index=False)
    analysis.plot_convergence(curves, optimum, f"Convergence on {name}",
                              RESULTS / f"{name}_convergence.png")
    analysis.plot_boxplot(lengths, optimum, f"Final tour lengths over {RUNS} runs on {name}",
                          RESULTS / f"{name}_boxplot.png")
    analysis.plot_tour(coords, best_tour, f"Best tour on {name}: {best_algo}, length {best_length}",
                       RESULTS / f"{name}_best_tour.png")

    print(f"\n{name} (optimum = {optimum})\n{summary}\n")
    print(tests.round(6).to_string(index=False), "\n")


if __name__ == "__main__":
    RESULTS.mkdir(exist_ok=True)
    for name in sys.argv[1:] or INSTANCES:
        coords, distances = load_tsp(f"data/{name}.tsp")
        lengths, curves, best = run_instance(name, coords, distances)
        save_results(name, INSTANCES[name], coords, lengths, curves, best)
