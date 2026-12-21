"""The manifest: what the app needs to know about each view beyond its DICOM header."""

from typing import Any

import pandas as pd

from pinpoint_data.sources import View

SOURCE = {
    "collection": "Breast-Cancer-Screening-DBT",
    "doi": "10.7937/E4WT-CD02",
    "license": "CC BY-NC 4.0",
}


def view_entry(view: View, boxes: pd.DataFrame, **derived: Any) -> dict[str, Any]:
    """The Duke codes and boxes of a view, with what the build derived from its pixels. Coordinates
    follow Duke: whole frame, after the 180-degree rotation when `rotate180` is set."""
    own = boxes[(boxes.StudyUID == view.study) & (boxes.View == view.code)]
    return {
        "view": view.code,
        "laterality": view.laterality,
        "position": view.position,
        **derived,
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
