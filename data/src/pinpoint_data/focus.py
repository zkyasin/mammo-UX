"""Where each part of a tomosynthesis volume is in focus.

A structure is sharp in the frame of its depth and blurred in the others. Sharpness here is the
energy of the Laplacian of 4 x 4 pixel means: coarse enough to follow the edges of a lesion rather
than detector noise. It is summed over blocks of 16 x 16 pixels, then over each block's 3 x 3
neighbourhood, and the frame where it peaks is the block's focus.
"""

import numpy as np
import numpy.typing as npt

from pinpoint_data.volume import Volume

BLOCK = 16
SCALE = 4

Map = npt.NDArray[np.uint8]


def sharpness(volume: Volume) -> npt.NDArray[np.float64]:
    """Laplacian energy per frame and per block, shape (frames, rows // BLOCK, columns // BLOCK)."""
    frames, rows, columns = volume.shape
    h, w = rows // BLOCK, columns // BLOCK
    out = np.empty((frames, h, w))
    for i, frame in enumerate(volume):
        means = frame[: h * BLOCK, : w * BLOCK].astype(np.float64)
        means = means.reshape(h * BLOCK // SCALE, SCALE, w * BLOCK // SCALE, SCALE).mean(
            axis=(1, 3)
        )
        laplacian = np.zeros_like(means)
        laplacian[1:-1, 1:-1] = (
            4 * means[1:-1, 1:-1]
            - means[:-2, 1:-1]
            - means[2:, 1:-1]
            - means[1:-1, :-2]
            - means[1:-1, 2:]
        )
        n = BLOCK // SCALE
        out[i] = (laplacian**2).reshape(h, n, w, n).sum(axis=(1, 3))
    return out


def focus(volume: Volume) -> tuple[Map, Map]:
    """For each block, the frame where its neighbourhood is sharpest, and a confidence from 0 to
    255: how far that peak stands above the block's median over all frames."""
    energy = sharpness(volume)
    padded = np.pad(energy, ((0, 0), (1, 1), (1, 1)), mode="edge")
    h, w = energy.shape[1:]
    around = np.sum([padded[:, i : i + h, j : j + w] for i in range(3) for j in range(3)], axis=0)
    peak = around.max(axis=0)
    rise = peak - np.median(around, axis=0)
    confidence = np.divide(rise, peak, out=np.zeros_like(peak), where=peak > 0)
    return around.argmax(axis=0).astype(np.uint8), np.round(confidence * 255).astype(np.uint8)
