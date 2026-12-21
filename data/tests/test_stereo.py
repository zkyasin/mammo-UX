import numpy as np

from pinpoint_data.stereo import ANGLE, pair, shift_per_frame


def test_depth_comes_back_from_the_shift_between_the_two_projections() -> None:
    volume = np.zeros((40, 5, 300), dtype=np.uint16)
    volume[30, 2, 150] = 1000
    left, right = pair(volume)
    x1, x2 = int(left[2].argmax()), int(right[2].argmax())
    assert x1 < 150 < x2
    z = (x2 - x1) / (2 * shift_per_frame(ANGLE))
    assert abs(z - 30) < 0.5


def test_keeps_the_intensity_scale() -> None:
    volume = np.full((10, 4, 50), 500, dtype=np.uint16)
    assert pair(volume)[:, :, 30:].max() == 500
