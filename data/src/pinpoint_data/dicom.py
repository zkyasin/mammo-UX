"""Lossless transcoding of multi-frame DICOM files to HTJ2K."""

from pathlib import Path

import imagecodecs
import numpy as np
import pydicom
from pydicom.dataset import Dataset
from pydicom.encaps import encapsulate_extended, generate_fragmented_frames
from pydicom.uid import HTJ2KLosslessRPCL, generate_uid

from pinpoint_data.volume import Volume


def frames(ds: Dataset) -> Volume:
    pixels: Volume = ds.pixel_array
    return pixels.reshape(-1, ds.Rows, ds.Columns)


def transcode(ds: Dataset, pixels: Volume, target: Path) -> None:
    """Write `ds` with every frame re-encoded as lossless HTJ2K in resolution-first (RPCL) order,
    so a client can show a frame from the first bytes it receives. An extended offset table lets
    it fetch any frame on its own. Every other attribute is kept as is."""
    if int(pixels.max()) >= 1 << ds.BitsStored:
        raise ValueError(f"pixel values exceed BitsStored={ds.BitsStored}")
    encoded = [
        bytes(
            imagecodecs.htj2k_encode(
                np.ascontiguousarray(frame),
                bitspersample=ds.BitsStored,
                reversible=True,
                prog_order="RPCL",
            )
        )
        for frame in pixels
    ]
    data, offsets, lengths = encapsulate_extended(encoded)
    ds.PixelData = data
    ds["PixelData"].VR = "OB"
    ds["PixelData"].is_undefined_length = True
    ds.ExtendedOffsetTable = offsets
    ds.ExtendedOffsetTableLengths = lengths
    ds.file_meta.TransferSyntaxUID = HTJ2KLosslessRPCL
    target.parent.mkdir(parents=True, exist_ok=True)
    ds.save_as(target, enforce_file_format=True)


def derive(header: Dataset, frames: int, description: str) -> Dataset:
    """The header of a new image computed from `header`'s, with `frames` frames and its own UID."""
    ds = header.copy()
    ds.SOPInstanceUID = ds.file_meta.MediaStorageSOPInstanceUID = generate_uid()
    ds.ImageType = ["DERIVED", "SECONDARY"]
    ds.DerivationDescription = description
    ds.NumberOfFrames = frames
    ds.PerFrameFunctionalGroupsSequence = ds.PerFrameFunctionalGroupsSequence[:frames]
    return ds


def decode(path: Path) -> Volume:
    """Decode a file written by `transcode` frame by frame, through its extended offset table."""
    ds = pydicom.dcmread(path)
    fragments = generate_fragmented_frames(
        ds.PixelData,
        number_of_frames=ds.NumberOfFrames,
        extended_offsets=(ds.ExtendedOffsetTable, ds.ExtendedOffsetTableLengths),
    )
    return np.stack([imagecodecs.htj2k_decode(b"".join(frame)) for frame in fragments])
