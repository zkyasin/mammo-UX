# Pinpoint

Touch-first review of mammography and breast tomosynthesis images in the browser. Pinpoint is a
workbench for trying out, and measuring, new ways to navigate an image and to locate a finding
precisely, for example when a biopsy is being prepared.

It is a research prototype: not a medical device, not for clinical use.

## Development

The application lives in `app/` and needs Node 22.22, 24.15 or 26.

```sh
cd app
npm ci
npm start
```

`npm run lint`, `npm run format`, `npm test` and `npm run build` are the checks that CI runs.
