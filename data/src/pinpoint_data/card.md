---
license: cc-by-nc-4.0
pretty_name: Pinpoint cases
tags:
  - medical-imaging
  - dicom
  - mammography
  - digital-breast-tomosynthesis
---

# Pinpoint cases

Three digital breast tomosynthesis studies, four views each, served to the
[Pinpoint](https://github.com/zkyasin/mammo-UX) review prototype. They are taken unchanged from the
Duke Breast Cancer Screening DBT collection, apart from the encoding.

## Files

- `<study>/<view>.dcm`: one Breast Tomosynthesis Image per view (Hologic Selenia Dimensions, 10-bit).
  The source files used lossless JPEG 2000. Here every frame is re-encoded as lossless HTJ2K in
  resolution-first order (transfer syntax 1.2.840.10008.1.2.4.202), with an extended offset table so
  that a single frame can be fetched with an HTTP range request. Pixel values and all other data
  elements are identical to the source; only the encoding and the file meta information differ.
- `<study>/<view>.focus`: where each part of the view is in focus, for jumping to the frame of a
  structure in one touch. For each block of 16 x 16 pixels (in the orientation of the manifest),
  one byte gives the frame where the block's neighbourhood is sharpest, row by row; a second plane
  of the same size gives a confidence from 0 to 255. Sharpness is the energy of the Laplacian of
  4 x 4 pixel means. On the 14 Duke lesions here, the focus at the lesion's center falls within
  3 frames of the annotated central slice for 9, with a median gap of 2 frames.
- `<study>/<view>.stereo.dcm`: a simulated stereotactic pair, two frames at -15 and +15 degrees,
  in the stored orientation of the view, for biopsy planning. Each is the mean of the reconstructed
  frames, every frame shifted sideways by its height times tan(15 degrees). The headers give no
  geometry, so frames are taken as 1 mm apart (65 frames for 59 mm of compressed breast) with frame 0
  against the detector, and pixels as 0.1 mm. It is marked as a derived image with its own UID.
- `manifest.json`: for each view, what the headers do not say.
  - `view`, `laterality`, `position`: the Duke view code. Some headers carry a wrong laterality;
    the Duke tables are the reference.
  - `rotate180`: whether the frames must be rotated by 180 degrees so that a right breast meets the
    right edge of the image and a left breast the left edge, as in the Duke reference code.
  - `crop`: the smallest box holding the breast in every frame, after that rotation.
  - `nipple`: the breast's point farthest from the chest wall, found automatically; in a well
    positioned view, the nipple.
  - `focus`: the focus map's file, block size and size in blocks.
  - `stereo`: the stereo pair's file, its angle, and how many pixels a structure moves per frame of
    height, so that height = (x2 - x1) / (2 * shiftPerFrame) frames.
  - `findings`: the Duke boxes of biopsied lesions, on the central slice of each lesion, in the same
    coordinates. `distortion` marks architectural distortions.

The headers give no in-plane pixel spacing, so distances are known in pixels only.

## Licence and attribution

CC BY-NC 4.0, as the source collection. Please cite:

- Buda M, Saha A, Walsh R, et al. A Data Set and Deep Learning Algorithm for the Detection of Masses
  and Architectural Distortions in Digital Breast Tomosynthesis Images. JAMA Network Open.
  2021;4(8):e2119100.
- The collection: https://doi.org/10.7937/E4WT-CD02
- Clark K, Vendt B, Smith K, et al. The Cancer Imaging Archive (TCIA): Maintaining and Operating a
  Public Information Repository. Journal of Digital Imaging. 2013;26(6):1045-1057.

Research use only: not for clinical use.
