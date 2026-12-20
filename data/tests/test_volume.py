import numpy as np

from pinpoint_data.volume import Box, breast_box, needs_rotation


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
