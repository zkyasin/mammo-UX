from pathlib import Path

import numpy as np
import pydicom
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, HTJ2KLosslessRPCL, generate_uid

from pinpoint_data import dicom


def ten_bit_volume() -> Dataset:
    pixels = np.random.default_rng(0).integers(0, 1024, (3, 40, 30), dtype=np.uint16)
    ds = Dataset()
    ds.file_meta = FileMetaDataset()
    ds.file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    ds.SOPClassUID = "1.2.840.10008.5.1.4.1.1.13.1.3"
    ds.SOPInstanceUID = generate_uid()
    ds.file_meta.MediaStorageSOPClassUID = ds.SOPClassUID
    ds.file_meta.MediaStorageSOPInstanceUID = ds.SOPInstanceUID
    ds.Rows, ds.Columns, ds.NumberOfFrames = 40, 30, 3
    ds.SamplesPerPixel, ds.PhotometricInterpretation = 1, "MONOCHROME2"
    ds.BitsAllocated, ds.BitsStored, ds.HighBit, ds.PixelRepresentation = 16, 10, 9, 0
    ds.PixelData = pixels.tobytes()
    return ds


def test_transcode_is_lossless_and_frame_addressable(tmp_path: Path) -> None:
    source = ten_bit_volume()
    pixels = dicom.frames(source)
    target = tmp_path / "view.dcm"

    dicom.transcode(source, pixels, target)

    written = pydicom.dcmread(target)
    assert written.file_meta.TransferSyntaxUID == HTJ2KLosslessRPCL
    assert len(written.ExtendedOffsetTableLengths) == 3 * 8
    np.testing.assert_array_equal(dicom.decode(target), pixels)


def test_transcode_refuses_values_beyond_bits_stored(tmp_path: Path) -> None:
    source = ten_bit_volume()
    pixels = dicom.frames(source).copy()
    pixels[0, 0, 0] = 1024
    try:
        dicom.transcode(source, pixels, tmp_path / "view.dcm")
    except ValueError:
        return
    raise AssertionError("expected a ValueError")
