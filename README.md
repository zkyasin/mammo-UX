# Pinpoint

Touch-first review of mammography and breast tomosynthesis images in the browser. Pinpoint is a
workbench for trying out, and measuring, new ways to navigate an image and to locate a finding
precisely, for example when a biopsy is being prepared.

It is a research prototype: not a medical device, not for clinical use.

**Demo:** https://zkyasin.github.io/mammo-UX/ (best on a tablet; mouse, trackpad and keyboard work too)

**Design notes:** [DESIGN.md](DESIGN.md) gives the reasons behind each interaction, the alternatives
the lab compares, and the HCI work they build on.

![The four views of a study, with a lesion targeted on the right CC and MLO, and its location](docs/reading.jpg)

## What it explores

**Reading.** The four views of a study hang back to back at the chest wall, at the same physical
size, as the IHE Mammography Image profile asks, and each can be moved on its own. Pan, zoom and
frame scrolling keep their momentum and settle on the fitted view or on one image pixel per screen
pixel. A rail along the outer edge of each view moves through the tomosynthesis frames; tapping
the tissue jumps to the frame where it is sharpest, from a focus map computed offline, and shows
how sure the map is. Contrast has three gestures to compare: a two-finger slide, one finger while
the thumb holds a button, and a two-finger tap that fits the window to the tissue under it.
Coverage tints the breast not yet seen at full resolution.

**Locating.** Holding a finger still opens a loupe above it, so the finger never hides the point;
a second finger turned around the first sets the magnification, and an optional magnet pulls the
crosshair to the brightest spot nearby. Lifting proposes the point, sliding from it confirms. A
pen aims at once while fingers keep moving the image. A target on a CC draws, on the MLO of the
same breast, the arc at the same distance from the nipple; a second target there gives the clock
position, quadrant, depth third and distance to the nipple.

<img src="docs/loupe.jpg" alt="The loupe open over the left MLO, at 5.1 times" width="500">

**Biopsy.** A simulated stereotactic pair of the chosen view, at −15 and +15 degrees: aim at the
lesion on one image, then on the other, where the aim is held on the line the lesion must lie on.
The sideways gap gives its height above the detector, compared with the Duke central slice. A 3D
view shows the approach: the compressed breast (thickness from the header) on the detector, the
paddle open over the target, the needle, and the margin left between its tip, once fired, and the
detector. The target exports as a DICOM Comprehensive SR: its height, and a point on the
tomosynthesis frame at that height, referenced by instance and frame.

![The stereo pair with the lesion targeted on both images, its height, and the 3D approach](docs/biopsy.jpg)

**Lab.** Three tasks, each comparing techniques in the order of a Latin square row that changes
with every session. Time runs from the first touch to the confirmation or to Done. Results stay on
the device and export as CSV, one file per task.

| Task     | Compares                                           | Each trial                                                                                     | Error                                     |
| -------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Aiming   | Direct touch, the loupe, the loupe and its magnet  | Aim at a ringed point and confirm; eight points per technique                                  | Image pixels, with a shot grouping        |
| Contrast | Two-finger slide, thumb and finger, two-finger tap | Match a reference window drawn on the upper half of the view; eight windows per technique      | Mean gray-level gap over the breast, in % |
| Depth    | The rail alone, tap to focus                       | Bring a ringed Duke lesion into its sharpest frame from the central one; half the lesions each | Frames from the one Duke annotated        |

![A contrast trial: the reference window above, the reader's below](docs/lab.jpg)

## Interactions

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

`P` shows the frame rate; Findings shows the Duke lesion boxes and, for each confirmed target, its
distance to the nearest box center.

## How it is built

- **Streaming.** Every frame is stored as lossless HTJ2K in its own fragment, in resolution-first
  order. The app reads the DICOM header and the Extended Offset Table, then fetches single frames
  with HTTP range requests and decodes them with OpenJPH (WebAssembly) in workers. The first
  eighth of the central frame gives a quarter-resolution preview; that frame then loads alone, and
  the others nearest to the one in view first. Once Hugging Face has redirected a file to its CDN,
  reads go to the signed CDN address directly, and back through the redirect when it expires.
- **Rendering.** WebGL2 keeps the 16-bit stored values as integer textures; the fragment shader
  applies the rescale, the VOI function of the header (linear, linear exact or sigmoid) and the
  MONOCHROME1 inversion, and averages pixels when the image is minified. Marks are drawn on a 2D
  canvas above, in the same frame.
- **Motion.** Pointer events go to a gesture recognizer and a drawing loop outside Angular's
  change detection. Camera, frame and window are critically damped springs; a fling keeps the
  momentum of the finger, and past the edge the image stretches like a scroll view.
- **App.** Angular 22 without zone.js, with signals; Biopsy (three.js) and the SR export (dcmjs)
  load on demand.
- **Data.** A Python package downloads the studies, re-encodes and checks every frame against the
  source pixels, computes the focus maps and the stereo pairs, and publishes the dataset.

## Limits

- The stereo pair is computed from the tomosynthesis frames, in an assumed geometry (1 mm between
  frames, 0.1 mm pixels) described in the [dataset card](https://huggingface.co/datasets/Ya-SinZ/pinpoint-cases); it is not a stereotactic acquisition.
- The headers give no pixel spacing, so distances are in image pixels and there is no true size.
- The location assumes the usual display: lateral side up on the CC, superior side up on the MLO.
  The MLO is oblique, so the clock position is an estimate, as when a reader works it out from the
  films.
- The focus map puts 9 of the 14 annotated lesions within 3 frames of the Duke slice.
- The lab is an instrument: its results so far are the author's own trials, not a user study.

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
