import numpy as np

from pinpoint_data.volume import Box, breast_box, needs_rotation, nipple


def frame_with_tissue_on(side: str) -> np.ndarray:
    frame = np.zeros((4, 6), np.uint16)
    frame[:, -2:] = 500 if side == "right" else 0
    frame[:, :2] = 500 if side == "left" else 0
    return frame


def test_right_breast_on_the_right_edge_stays() -> None:
    assert not needs_rotation(frame_with_tissue_on("right"), "R")


def test_right_breast_on_the_left_edge_is_rotated() -> None:
    assert needs_rotation(frame_with_tissue_on("left"), "R")


def test_left_breast_on_the_left_edge_stays() -> None:
    assert not needs_rotation(frame_with_tissue_on("left"), "L")


def test_breast_box_spans_all_frames() -> None:
    volume = np.zeros((2, 10, 8), np.uint16)
    volume[0, 2:4, 5:8] = 1
    volume[1, 6, 3] = 1
    assert breast_box(volume) == Box(x=3, y=2, width=5, height=5)


def test_nipple_is_the_point_farthest_from_the_chest_wall() -> None:
    # A right breast against the right edge, bulging furthest left on rows 4 and 5.
    frame = np.zeros((10, 30), dtype=np.uint16)
    for row, start in enumerate([20, 15, 10, 6, 3, 3, 6, 10, 15, 20]):
        frame[row, start:] = 100
    volume = np.stack([frame, frame])
    assert nipple(volume, "R") == (3, 4)
    assert nipple(volume[:, :, ::-1], "L") == (26, 4)
