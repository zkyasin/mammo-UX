# Pinpoint

Touch-first review of mammography and breast tomosynthesis images in the browser. Pinpoint is a
workbench for trying out, and measuring, new ways to navigate an image and to locate a finding
precisely, for example when a biopsy is being prepared.

It is a research prototype: not a medical device, not for clinical use.

**Demo:** https://zkyasin.github.io/mammo-UX/ (best on a tablet; mouse, trackpad and keyboard work too)

## Interactions

The four views of a study hang back to back at the chest wall, at the same physical size, as the
IHE Mammography Image profile asks. Each one can be moved on its own.

| To                                                                 | Touch                                                                                                                                                                                                       | Mouse, trackpad, keyboard                                       |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Pan                                                                | Drag one finger; a fling keeps its momentum                                                                                                                                                                 | Shift + wheel, arrow keys                                       |
| Zoom                                                               | Pinch; releases near the fitted view or 1:1 land on it                                                                                                                                                      | Pinch or Ctrl + wheel, `+` and `-`                              |
| One image pixel per screen pixel                                   | Double tap, again to come back                                                                                                                                                                              | Double click, `A`; `F` fits                                     |
| Move through the frames                                            | Drag the rail along the outer edge of the view; a flick keeps going                                                                                                                                         | Wheel, `Page Up` and `Page Down`                                |
| Jump to the frame where the tissue is sharpest                     | Tap it                                                                                                                                                                                                      | Click it                                                        |
| Slab                                                               | Two fingers on the rail: the further apart, the more frames averaged                                                                                                                                        |                                                                 |
| Show all four views, one projection’s pair, or the view being read | `Show` in the toolbar; views glide to their new place                                                                                                                                                       | The same                                                        |
| Contrast, three variants                                           | Slide two fingers, or drag one while the thumb holds a button, or tap the tissue with two fingers to fit the window to it                                                                                   | Right-drag, or the histogram; `R` resets                        |
| Aim                                                                | Hold a finger still: a loupe opens above it, a second finger turned around it magnifies; lift to propose the point, slide from it to confirm                                                                | Hold the button, the same way; `Enter` confirms, `Escape` drops |
| Aim with a pen                                                     | The pen aims at once, while fingers keep moving the image                                                                                                                                                   |                                                                 |
| Locate a lesion                                                    | Confirm a target on a CC: the MLO of the same breast shows the arc at the same distance from the nipple; confirm one there too to read the clock position, quadrant, depth third and distance to the nipple | The same with the mouse                                         |

Frames load nearest first around the one in view. The jump to the sharpest frame uses a focus map
computed offline for each view, and shows its confidence.

**Lab** runs three tasks, each comparing techniques in the order of a Latin square row that
changes with every session. Results stay on the device and export as CSV, one file per task.

| Task     | Compares                                           | Each trial                                                                                     | Error                                     |
| -------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Aiming   | Direct touch, the loupe, the loupe and its magnet  | Aim at a ringed point and confirm; eight points per technique                                  | Image pixels, with a shot grouping        |
| Contrast | Two-finger slide, thumb and finger, two-finger tap | Match a reference window drawn on the upper half of the view; eight windows per technique      | Mean gray-level gap over the breast, in % |
| Depth    | The rail alone, tap to focus                       | Bring a ringed Duke lesion into its sharpest frame from the central one; half the lesions each | Frames from the one Duke annotated        |

Time runs from the first touch to the confirmation or to Done.

**Biopsy** plans on a simulated stereotactic pair of the chosen view, at −15 and +15 degrees: aim at
the lesion on one image, then on the other, where the aim is held on the line the lesion must lie
on. The sideways gap gives its height above the detector, compared with the Duke central slice.
A 3D view shows the approach: the compressed breast (thickness from the header) on the detector,
the paddle open over the target, the needle, and the margin left between its tip, once fired, and
the detector. The target exports as a DICOM Comprehensive SR: its height, and a point on the
tomosynthesis frame at that height, referenced by instance and frame. The pair is computed from the
tomosynthesis frames, in an assumed geometry described
in the dataset card.

The location assumes the usual display: lateral side up on the CC, superior side up on the MLO.
The MLO is oblique, so the clock position is an estimate, as when a reader works it out from the
films. The magnet pulls the crosshair to the
brightest spot nearby. Findings shows the Duke lesion boxes
and, for each confirmed target, its distance to the nearest box center. Coverage tints the breast not yet seen at full resolution (one image pixel per screen pixel) and
gives, for each view, the share seen and how much of the screen the breast fills. `P` shows the
frame rate.

## Data

The images are three digital breast tomosynthesis studies from the Duke Breast Cancer Screening DBT
collection (CC BY-NC 4.0), served from the
[pinpoint-cases](https://huggingface.co/datasets/Ya-SinZ/pinpoint-cases) dataset. `data/` builds that
dataset: it downloads the studies from the Imaging Data Commons, re-encodes every frame losslessly
as HTJ2K so that the app can stream a single frame, checks the result against the source pixels,
and writes a manifest with the Duke view codes, orientation fixes and lesion boxes.

```sh
cd data
uv run pinpoint-data build out
uv run pinpoint-data publish out Ya-SinZ/pinpoint-cases
```

## Development

The application lives in `app/` and needs Node 22.22, 24.15 or 26.

```sh
cd app
npm ci
npm start
```

`npm run lint`, `npm run format`, `npm test` and `npm run build` are the checks that CI runs.
