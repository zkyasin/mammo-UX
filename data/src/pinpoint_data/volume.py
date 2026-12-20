"""Orientation and extent of a tomosynthesis volume."""

from typing import NamedTuple

import numpy as np
import numpy.typing as npt

Volume = npt.NDArray[np.uint16]


class Box(NamedTuple):
    x: int
    y: int
    width: int
    height: int


def needs_rotation(first_frame: Volume, laterality: str) -> bool:
    """Apply the rule of the Duke reference code: a right breast meets the right edge of the image
    and a left breast the left edge, so that the two sides can be hung back to back. Some files are
    stored the other way round and must be rotated by 180 degrees; the Duke boxes assume it."""
    tissue_on_right = int(first_frame[:, -1].sum()) > int(first_frame[:, 0].sum())
    return tissue_on_right != (laterality == "R")


def breast_box(volume: Volume) -> Box:
    """Smallest box holding every non-zero pixel of every frame."""
    tissue = volume.any(axis=0)
    rows = np.flatnonzero(tissue.any(axis=1))
    cols = np.flatnonzero(tissue.any(axis=0))
    return Box(int(cols[0]), int(rows[0]), int(cols[-1] - cols[0] + 1), int(rows[-1] - rows[0] + 1))
