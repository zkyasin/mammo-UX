"""Duke tables and DICOM files, read from TCIA and the Imaging Data Commons."""

from dataclasses import dataclass
from pathlib import Path
from urllib.request import urlretrieve

import pandas as pd
from idc_index import index

from pinpoint_data.cases import BOX_TABLES, PATH_TABLES


@dataclass(frozen=True)
class View:
    study: str
    patient: str
    code: str  # Duke view code: rcc, lmlo, rmlo1...
    series_uid: str

    @property
    def laterality(self) -> str:
        return self.code[0].upper()

    @property
    def position(self) -> str:
        return self.code[1:].rstrip("0123456789").upper()


def read_table(url: str, cache: Path) -> pd.DataFrame:
    """Read a Duke table, downloaded once into `cache`."""
    path = cache / url.rsplit("/", 1)[1]
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        urlretrieve(url, path)
    return pd.read_csv(path)


def read_views(studies: tuple[str, ...], cache: Path) -> list[View]:
    paths = pd.concat(read_table(url, cache) for url in PATH_TABLES)
    paths = paths[paths.StudyUID.isin(studies)].drop_duplicates(["StudyUID", "View"])
    return [
        View(r["StudyUID"], r["PatientID"], r["View"], r["classic_path"].split("/")[3])
        for r in paths.sort_values(["StudyUID", "View"]).to_dict("records")
    ]


def read_boxes(studies: tuple[str, ...], cache: Path) -> pd.DataFrame:
    boxes = pd.concat(read_table(url, cache) for url in BOX_TABLES)
    return boxes[boxes.StudyUID.isin(studies)]


def download(views: list[View], directory: Path) -> dict[View, Path]:
    """Download each series once and return its single DICOM file."""
    missing = [v.series_uid for v in views if not any((directory / v.series_uid).glob("*.dcm"))]
    if missing:
        index.IDCClient().download_from_selection(
            seriesInstanceUID=missing,
            downloadDir=str(directory),
            dirTemplate="%SeriesInstanceUID",
            show_progress_bar=False,
        )
    return {v: next((directory / v.series_uid).glob("*.dcm")) for v in views}
