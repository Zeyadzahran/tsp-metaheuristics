# TSP with five recent metaheuristics

This project compares five recent algorithms from Mealpy on the Travelling Salesman Problem: ESO (2025), RIME, EVO, FLA and CoatiOA (all 2023). It uses three TSPLIB instances with known optimal tours: eil51, berlin52 and kroA100.

**Live visualizer:** https://zeyadzahran.github.io/tsp-metaheuristics/visualizer/

## Visualizer

The visualizer replays one recorded run of each algorithm side by side: the best tour each one has found, how fast its tour length drops, how diverse its population stays, and where the population moves. It is a static page, so it also opens offline by double-clicking `visualizer/index.html`.

To record it again (for example after changing the settings in `main.py`):

```sh
python record_viz.py
```

Each finished run is cached in `visualizer/.cache/`, so later runs only redo what changed. Delete that folder to record from scratch.

## Run

```sh
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python main.py                   # or: python main.py berlin52
```

## Files

- `tsp.py` reads a TSPLIB file, turns a solution into a tour and computes its length.
- `main.py` holds the settings and runs every algorithm on every instance.
- `analysis.py` builds the Best/Mean/Worst/Std table, runs the Wilcoxon test and draws the figures.
- `record_viz.py` records one run of every algorithm for the visualizer.
- `visualizer/` holds the visualizer page (`index.html`, `style.css`, `app.js`) and the recording (`data.js`).
- `data/` contains the three TSPLIB instances.
- `results/` gets, for each instance, the final length of every run (`_runs.csv`), the Best/Mean/Worst/Std table (`_summary.csv`), the Wilcoxon tests (`_wilcoxon.csv`), the convergence curves, a boxplot of the final lengths and the best tour found.

## Results

Mean tour length over 30 runs (lower is better):

| Algorithm | eil51 (optimum 426) | berlin52 (optimum 7,542) | kroA100 (optimum 21,282) |
| --- | ---: | ---: | ---: |
| **RIME** | **559.4** | **10,300.6** | **63,768.3** |
| FLA | 1,085.6 | 20,414.1 | 109,896.6 |
| EVO | 1,150.4 | 20,705.8 | 122,252.1 |
| CoatiOA | 1,207.6 | 21,419.5 | 130,620.0 |
| ESO | 1,229.3 | 20,968.6 | 140,588.1 |

RIME ranks first on all three instances, and the Wilcoxon test finds its difference from every other algorithm significant (p < 0.05). The other four converge early and then stall, while RIME keeps improving until the end of the budget.

![Convergence on kroA100](results/kroA100_convergence.png)

## Setup of the experiment

- A solution is n numbers between 0 and 1 (random-key encoding). Sorting them gives the order of the cities.
- Each algorithm gets 30 runs (seeds 1 to 30), a population of 30 and 50,000 fitness evaluations per run.
- In each run, all five algorithms start from the same initial population.
- The Wilcoxon signed-rank test compares the best algorithm with each of the others (p < 0.05 means the difference is significant).

## About `vendor/`

The PyPI release of Mealpy (3.0.3) does not install on recent Python versions, and its ESO and EVO have small bugs. `vendor/` holds a build of the newer Mealpy source from GitHub, with the two fixes listed in `mealpy-fixes.patch`.
