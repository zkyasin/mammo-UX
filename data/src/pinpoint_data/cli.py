"""pinpoint-data build OUT | publish OUT REPO | fixture SOURCE OUT"""

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
import pydicom
from huggingface_hub import HfApi

from pinpoint_data import dicom
from pinpoint_data.cases import STUDIES
from pinpoint_data.manifest import manifest, view_entry
from pinpoint_data.sources import download, read_boxes, read_views
from pinpoint_data.volume import breast_box, needs_rotation

CARD = Path(__file__).with_name("card.md")


def build(out: Path, cache: Path) -> None:
    views = read_views(STUDIES, cache / "tables")
    boxes = read_boxes(STUDIES, cache / "tables")
    files = download(views, cache / "idc")
    entries = {}
    for view, source in files.items():
        ds = pydicom.dcmread(source)
        pixels = dicom.frames(ds)
        rotate = needs_rotation(pixels[0], view.laterality)
        crop = breast_box(np.rot90(pixels, 2, axes=(1, 2)) if rotate else pixels)
        file = f"{view.study}/{view.code}.dcm"
        dicom.transcode(ds, pixels, out / file)
        if not np.array_equal(dicom.decode(out / file), pixels):
            raise RuntimeError(f"{file} does not decode to its source pixels")
        entries[view] = view_entry(view, file, rotate, crop, boxes)
        print(f"{file}: {len(pixels)} frames, {(out / file).stat().st_size >> 20} MB")
    (out / "manifest.json").write_text(json.dumps(manifest(entries), indent=2) + "\n")
    shutil.copy(CARD, out / "README.md")


def fixture(source: Path, out: Path) -> None:
    """Cut a small real volume out of `source` for the viewer's tests: three central frames of the
    breast, 48 x 64 pixels, transcoded like the cases, next to the pixels pydicom decodes from the
    source file as the reference."""
    ds = pydicom.dcmread(source)
    pixels = dicom.frames(ds)
    box = breast_box(pixels)
    z, y, x = len(pixels) // 2, box.y + box.height // 2, box.x + box.width // 2
    crop = np.ascontiguousarray(pixels[z - 1 : z + 2, y - 24 : y + 24, x - 32 : x + 32])
    ds.NumberOfFrames, ds.Rows, ds.Columns = crop.shape
    ds.PerFrameFunctionalGroupsSequence = ds.PerFrameFunctionalGroupsSequence[z - 1 : z + 2]
    dicom.transcode(ds, crop, out / "fixture.dcm")
    crop.astype("<u2").tofile(out / "fixture.u16")


def publish(out: Path, repo: str) -> None:
    HfApi().upload_folder(repo_id=repo, repo_type="dataset", folder_path=out)


def main() -> None:
    parser = argparse.ArgumentParser(prog="pinpoint-data")
    commands = parser.add_subparsers(dest="command", required=True)
    b = commands.add_parser("build", help="download, transcode and verify the cases")
    b.add_argument("out", type=Path)
    b.add_argument("--cache", type=Path, default=Path(".cache"))
    p = commands.add_parser("publish", help="upload a built folder to a Hugging Face dataset")
    p.add_argument("out", type=Path)
    p.add_argument("repo")
    f = commands.add_parser("fixture", help="write a small test volume and its reference pixels")
    f.add_argument("source", type=Path)
    f.add_argument("out", type=Path)
    args = parser.parse_args()
    if args.command == "build":
        build(args.out, args.cache)
    elif args.command == "publish":
        publish(args.out, args.repo)
    else:
        fixture(args.source, args.out)
