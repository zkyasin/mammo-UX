import numpy as np

from pinpoint_data.focus import BLOCK, focus


def blurred(image: np.ndarray, times: int) -> np.ndarray:
    out = image.astype(np.float64)
    for _ in range(times):
        out = (
            out
            + np.roll(out, 1, 0)
            + np.roll(out, -1, 0)
            + np.roll(out, 1, 1)
            + np.roll(out, -1, 1)
        ) / 5
    return out


def test_finds_the_frame_where_texture_is_sharp() -> None:
    texture = np.random.default_rng(0).integers(0, 1000, (4 * BLOCK, 4 * BLOCK))
    volume = np.stack([blurred(texture, abs(i - 6) * 3) for i in range(10)]).astype(np.uint16)
    slices, confidence = focus(volume)
    assert slices.shape == (4, 4)
    assert (slices == 6).all()
    assert confidence.min() > 128


def test_has_little_confidence_in_flat_tissue() -> None:
    volume = np.full((10, 2 * BLOCK, 2 * BLOCK), 500, dtype=np.uint16)
    _, confidence = focus(volume)
    assert confidence.max() == 0
