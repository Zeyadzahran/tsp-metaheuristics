"""The TSP problem: read a TSPLIB file, turn a solution into a tour, and measure its length."""

import numpy as np


def load_tsp(path):
    """Return the (x, y) coordinates of every city and the distance matrix between them."""
    coords = []
    reading = False
    for line in open(path):
        line = line.strip()
        if line == "NODE_COORD_SECTION":
            reading = True
        elif line == "EOF":
            break
        elif reading and line:
            _, x, y = line.split()
            coords.append((float(x), float(y)))
    coords = np.array(coords)

    # TSPLIB rule (EUC_2D): straight-line distance rounded to the nearest integer
    diff = coords[:, None, :] - coords[None, :, :]
    distances = np.floor(np.sqrt((diff ** 2).sum(axis=2)) + 0.5).astype(int)
    return coords, distances


def decode(position):
    """Random-key encoding: a solution is n numbers in [0, 1].
    Visiting the cities in order of their numbers (smallest first) gives the tour."""
    return np.argsort(position)


def tour_length(tour, distances):
    """Sum of the edges in the tour, including the edge from the last city back to the first."""
    next_city = np.roll(tour, -1)
    return int(distances[tour, next_city].sum())
