"""Tables, statistical test and figures for the results of one instance."""

import matplotlib
matplotlib.use("Agg")  # save figures to files without opening windows
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.stats import wilcoxon


def summary_table(lengths, optimum):
    """Best, mean, worst and standard deviation of the final tour length of each algorithm.
    `lengths` has one row per run and one column per algorithm."""
    table = pd.DataFrame({
        "best": lengths.min(),
        "mean": lengths.mean(),
        "worst": lengths.max(),
        "std": lengths.std(),
        "mean_gap_%": 100 * (lengths.mean() - optimum) / optimum,  # distance from the optimum
    }).round(2)
    table["rank"] = table["mean"].rank().astype(int)
    return table.rename_axis("algorithm")


def wilcoxon_table(lengths):
    """Compare the best algorithm (lowest mean) with each of the others.
    The test is paired: in each run, both algorithms used the same seed and starting population."""
    best = lengths.mean().idxmin()
    rows = []
    for other in lengths.columns.drop(best):
        p = wilcoxon(lengths[best], lengths[other]).pvalue
        rows.append({"best": best, "vs": other, "p_value": p, "significant": p < 0.05})
    return pd.DataFrame(rows)


def plot_convergence(curves, optimum, title, path):
    """One line per algorithm: the best length found so far, averaged over all runs."""
    plt.figure(figsize=(8, 4.5))
    for algo, algo_curves in curves.items():
        mean_curve = np.mean(algo_curves, axis=0)
        plt.plot(np.arange(1, len(mean_curve) + 1), mean_curve, label=algo)
    plt.axhline(optimum, color="gray", linestyle=":", label="Known optimum")
    plt.xscale("log")  # log scale shows the fast early phase and the slow late phase together
    plt.xlabel("Fitness evaluations (log scale)")
    plt.ylabel("Best tour length (mean of all runs)")
    plt.title(title)
    plt.legend(loc="upper left", bbox_to_anchor=(1.02, 1))  # legend outside, so it hides no line
    plt.grid(alpha=0.3)
    plt.tight_layout()
    plt.savefig(path, dpi=150)
    plt.close()


def plot_boxplot(lengths, optimum, title, path):
    """Spread of the final tour length over all runs: a short box means a stable algorithm."""
    plt.figure(figsize=(7, 4.5))
    plt.boxplot(lengths.values, tick_labels=lengths.columns)
    plt.axhline(optimum, color="gray", linestyle=":", label="Known optimum")
    plt.ylabel("Final tour length")
    plt.title(title)
    plt.legend()
    plt.grid(alpha=0.3, axis="y")
    plt.tight_layout()
    plt.savefig(path, dpi=150)
    plt.close()


def plot_tour(coords, tour, title, path):
    closed = np.append(tour, tour[0])  # go back to the first city
    plt.figure(figsize=(6, 5))
    plt.plot(coords[closed, 0], coords[closed, 1], "-o", markersize=3)
    plt.title(title)
    plt.tight_layout()
    plt.savefig(path, dpi=150)
    plt.close()
