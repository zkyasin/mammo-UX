"""The manifest: what the app needs to know about each view beyond its DICOM header."""

from typing import Any

import pandas as pd

from pinpoint_data.sources import View
from pinpoint_data.volume import Box, Point

SOURCE = {
    "collection": "Breast-Cancer-Screening-DBT",
    "doi": "10.7937/E4WT-CD02",
    "license": "CC BY-NC 4.0",
}


def view_entry(
    view: View,
    file: str,
    rotate: bool,
    crop: Box,
    nipple: Point,
    focus: dict[str, Any],
    boxes: pd.DataFrame,
) -> dict[str, Any]:
    """Coordinates follow Duke: whole frame, after the 180-degree rotation when `rotate` is set."""
    own = boxes[(boxes.StudyUID == view.study) & (boxes.View == view.code)]
    return {
        "view": view.code,
        "laterality": view.laterality,
        "position": view.position,
        "file": file,
        "rotate180": rotate,
        "crop": crop._asdict(),
        "nipple": nipple._asdict(),
        "focus": focus,
        "findings": [
            {
                "slice": int(b["Slice"]),
                "x": int(b["X"]),
                "y": int(b["Y"]),
                "width": int(b["Width"]),
                "height": int(b["Height"]),
                "class": str(b["Class"]),
                "distortion": bool(b["AD"]),
            }
            for b in own.to_dict("records")
        ],
    }


def manifest(views: dict[View, dict[str, Any]]) -> dict[str, Any]:
    studies: dict[str, dict[str, Any]] = {}
    for view, entry in views.items():
        study = studies.setdefault(
            view.study, {"id": view.study, "patient": view.patient, "views": []}
        )
        study["views"].append(entry)
    return {"source": SOURCE, "studies": list(studies.values())}
