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
- `manifest.json`: for each view, what the headers do not say.
  - `view`, `laterality`, `position`: the Duke view code. Some headers carry a wrong laterality;
    the Duke tables are the reference.
  - `rotate180`: whether the frames must be rotated by 180 degrees so that a right breast meets the
    right edge of the image and a left breast the left edge, as in the Duke reference code.
  - `crop`: the smallest box holding the breast in every frame, after that rotation.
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
