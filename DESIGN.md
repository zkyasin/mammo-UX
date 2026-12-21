# Design notes

Why each interaction in Pinpoint is shaped the way it is: the problem it answers, what it does,
and the alternative it is measured against in the lab. Numbers are the ones in the code.

## Principles

- **The image is the interface.** No tool to pick before acting: every gesture works on any view,
  directly. The chrome stays dim and at the edges, so the image sets the contrast of the room.
- **Physical motion.** The image follows the finger one to one, keeps the momentum of a fling and
  settles with critically damped springs, so it never oscillates. Scales that matter are stops,
  not menu items.
- **Precision without occlusion.** A finger hides what it points at. Wherever a point must be
  exact, the point is shown away from the finger, and placing it takes two steps.
- **Two hands, two roles.** After Guiard's kinematic chain, one hand frames and the other acts: a
  thumb holds a mode while a finger adjusts, and a pen aims while fingers move the image, as in
  Hinckley's "the pen writes, touch manipulates".
- **Measure before deciding.** Where there are two credible designs, both are settings, and the
  lab compares them on the same targets.

## Navigation

### Pan and zoom

Free pinch zoom lands on arbitrary scales, while a reader looks for two: the whole breast, and one
image pixel per screen pixel, where calcifications are judged. A pinch released within 0.2 (in
log scale) of the fitted view or of 1:1 settles on it; a double tap goes to 1:1 at the tapped
point and back. Past the edge of the breast, the image stretches like an iOS scroll view and
springs back, so the edge is felt rather than hit. The four views of a study move independently.

### Frames of a tomosynthesis stack

A breast tomosynthesis view holds 50 to 70 frames, and a tablet has no scroll wheel. Drew et al.
found that radiologists reading volumetric images fall into "drillers", who hold their gaze on a
region and scroll quickly through depth, and "scanners", who search each depth before moving on,
with drillers covering more and missing less. Pinpoint supports drilling with two tools:

- a **rail** along the outer edge of each view, away from the chest wall where there is no tissue,
  which scrubs through the frames with momentum; two fingers on the rail set a slab of up to 15
  frames averaged;
- **tap to focus**: a tap on the tissue jumps to the frame where that spot is sharpest, read from a
  focus map computed offline, and says how sure the map is.

The lab's depth task compares the rail alone with tap to focus on every annotated lesion.

### Contrast

On a desktop, window and level follow a right-button drag. On a touch screen, two fingers already
pan and zoom, so contrast needs a gesture of its own. Three variants, compared in the lab's
contrast task:

- **slide**: two fingers moving together, told apart from a pinch because they travel more than
  their spread changes;
- **thumb and finger**: the thumb holds a button while a finger drags, a mode kept only as long as
  it is held (a quasimode, in Raskin's terms), so it can never be left on by mistake;
- **two-finger tap**: the window fits the tissue under the fingers, from its 2nd to its 98th
  percentile.

A histogram with draggable bounds shows the window in every variant.

## Locating a finding

### Aiming

A fingertip covers several millimetres of screen and hides the very point it touches. Potter et al. showed that selecting on lift ("take-off"), with feedback
until then, beats selecting on contact; Vogel and Baudisch's Shift shows the occluded area in a
callout away from the finger; Benko et al. used a second finger to change the control-display
ratio for pixel-level selection.

Pinpoint combines them:

1. A finger held still for 350 ms opens a **loupe** above it, with a crosshair on the aimed pixel.
2. A second finger turned around the first sets the **magnification**, from 1.5× to 8×, without
   moving the first.
3. Lifting **proposes** the point; a short slide starting on the proposal **confirms** it. An
   accidental lift never commits a target.

A **direct** variant (no loupe) is the baseline. An optional **magnet** pulls the crosshair to the
brightest 3 × 3 spot nearby, which widens the effective target as the bubble cursor does, but from
the image's content rather than from a layout of targets. A **pen** aims at once, without the long
press, since its tip hides little.

The lab's aiming task compares direct touch, the loupe, and the loupe with its magnet.

### Between views

A lesion seen on the CC must be found on the MLO. Its distance to the nipple changes little
between the two views, so a target on one view draws, on the other view of the same breast, the
arc at that distance. A second target on that arc gives the location in the BI-RADS descriptors:
side, clock position, quadrant, depth third and distance from the nipple. The MLO is oblique, so
the clock position is an estimate, as when a reader works it out from the films.

### Biopsy planning

Stereotactic guidance takes two images at −15° and +15° and reads the depth of the target from
its parallax, which is horizontal only. In Pinpoint, the lesion is aimed at on one image; on the
other, the aim is held on the row it must lie on, so the two targets cannot be different
structures at different heights. The gap between them gives the height above the detector, and a
3D view shows the needle's approach, its throw and the margin left to the detector. The plan
leaves the browser as a DICOM Comprehensive SR referencing the tomosynthesis frame at that height.

The stereo pair is simulated from the tomosynthesis frames; the dataset card gives the assumed
geometry.

## Screen use

- **First image.** A blank screen while 1.7 MB frames download is lost time. Each view opens on a
  preview of its central frame at a quarter of the resolution, decoded from the first eighth of
  its bytes, which resolution-first order fills with the coarse levels. The full frame then
  loads before its neighbours and replaces the preview in place. In Chrome throttled to 20 Mbit/s,
  the four views show after 2.2 to 2.7 s instead of 10 to 25 s.
- **Hanging.** The four views hang back to back, justified to the chest wall and at the same
  physical size, as the IHE Mammography Image profile asks.
- **Layouts.** All four views, one projection's pair or the view being read. On a change, each view
  glides from where it was to its new place, so the eye keeps track of it.
- **Coverage.** Blocks of breast seen at 1:1 or closer are remembered. Coverage tints the rest in
  the yellow of cividis, a colour every kind of colour vision reads alike and that never appears
  in the image, and gives the share seen per view and how much of the screen the breast fills.

## Evaluation

The lab runs each task within subject: every technique on the same seeded trials, in the order of
a Latin square row that changes with each session, with error and time recorded per trial and
exported as CSV. The study is the author's own trials, so they describe how the techniques feel
and fail, not which one is better for radiologists. Technical measures stand on their own: frame
time (`P` shows its 95th percentile), and the focus map against the Duke annotations (9 of 14
lesions within 3 frames).

## References

- American College of Radiology. BI-RADS reference card, location descriptors.
  https://www.acr.org/-/media/ACR/Files/RADS/BI-RADS/BIRADS-Reference-Card.pdf
- Benko, H., Wilson, A. D., Baudisch, P. (2006). Precise selection techniques for multi-touch
  screens. CHI 2006. https://doi.org/10.1145/1124772.1124963
- Drew, T., Võ, M. L.-H., Olwal, A., Jacobson, F., Seltzer, S. E., Wolfe, J. M. (2013). Scanners
  and drillers: characterizing expert visual search through volumetric images. Journal of Vision
  13(10):3. https://doi.org/10.1167/13.10.3
- Grossman, T., Balakrishnan, R. (2005). The bubble cursor: enhancing target acquisition by dynamic
  resizing of the cursor's activation area. CHI 2005. https://doi.org/10.1145/1054972.1055012
- Guiard, Y. (1987). Asymmetric division of labor in human skilled bimanual action: the kinematic
  chain as a model. Journal of Motor Behavior 19(4), 486–517.
  https://doi.org/10.1080/00222895.1987.10735426
- Hinckley, K., Yatani, K., Pahud, M., Coddington, N., Rodenhouse, J., Wilson, A., Benko, H.,
  Buxton, B. (2010). Pen + touch = new tools. UIST 2010. https://doi.org/10.1145/1866029.1866036
- IHE Radiology. Mammography Image (MAMMO) profile. https://wiki.ihe.net/index.php/Mammography_Image
- Potter, R. L., Weldon, L. J., Shneiderman, B. (1988). Improving the accuracy of touch screens: an
  experimental evaluation of three strategies. CHI 1988.
- Raskin, J. (2000). The Humane Interface. Addison-Wesley.
- Vogel, D., Baudisch, P. (2007). Shift: a technique for operating pen-based interfaces using
  touch. CHI 2007. https://doi.org/10.1145/1240624.1240727
