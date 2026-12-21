"""A simulated stereotactic pair, for biopsy planning on tomosynthesis data.

Stereotactic biopsy locates a lesion in depth from two projections taken 15 degrees either side of
the perpendicular: a structure at height z above the detector moves sideways by z * tan(angle).
The pair here is simulated from the reconstructed frames: each frame is shifted by its height times
tan(angle), then the frames are averaged. Frames are taken as 1 mm apart with frame 0 against the
detector (65 frames for 59 mm of compressed breast in the Duke headers), and pixels as 0.1 mm wide,
as the headers give no pixel spacing.
"""

import math

import numpy as np

from pinpoint_data.volume import Volume

ANGLE = 15
FRAME_SPACING = 1.0
PIXEL_SPACING = 0.1


def shift_per_frame(angle: float = ANGLE) -> float:
    """How far, in pixels, a structure moves sideways per frame of height at `angle` degrees."""
    return FRAME_SPACING / PIXEL_SPACING * math.tan(math.radians(angle))


def project(volume: Volume, angle: float) -> Volume:
    """The mean of the frames, each moved sideways by its height times tan(angle)."""
    frames, rows, columns = volume.shape
    total = np.zeros((rows, columns))
    for z, frame in enumerate(volume):
        dx = round(z * shift_per_frame(angle))
        if abs(dx) >= columns:
            continue
        if dx >= 0:
            total[:, dx:] += frame[:, : columns - dx]
        else:
            total[:, :dx] += frame[:, -dx:]
    projection: Volume = np.round(total / frames).astype(np.uint16)
    return projection


def pair(volume: Volume) -> Volume:
    """Projections at -ANGLE and +ANGLE degrees, as two frames."""
    return np.stack([project(volume, -ANGLE), project(volume, ANGLE)])
