# Pinpoint

Touch-first review of mammography and breast tomosynthesis images in the browser. Pinpoint is a
workbench for trying out, and measuring, new ways to navigate an image and to locate a finding
precisely, for example when a biopsy is being prepared.

It is a research prototype: not a medical device, not for clinical use.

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
