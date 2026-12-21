import dcmjs from 'dcmjs';

import { ImageInfo } from '../dicom/image';

const COMPREHENSIVE_SR = '1.2.840.10008.5.1.4.1.1.88.33';
const EXPLICIT_LITTLE_ENDIAN = '1.2.840.10008.1.2.1';

/** Concepts with no standard code, in a local coding scheme as DICOM allows (99 prefix). */
const code = (value: string, meaning: string) => [
  { CodeValue: value, CodingSchemeDesignator: '99PINPOINT', CodeMeaning: meaning },
];

/** A target: where it is in the tomosynthesis frame at its height, and that height. */
export interface PlannedTarget {
  readonly x: number;
  readonly y: number;
  /** Index of the frame at the target's height, from 0. */
  readonly frame: number;
  readonly millimetres: number;
}

/**
 * A DICOM Comprehensive SR holding a biopsy target: its height above the detector, and a point on
 * the tomosynthesis frame at that height, referenced by SOP instance and frame number. It belongs to
 * the image's study and patient, in a series of its own, and says the geometry was simulated.
 */
export function targetReport(
  image: ImageInfo,
  target: PlannedTarget,
  now = new Date(),
): ArrayBuffer {
  const { DicomMetaDictionary, DicomDict } = dcmjs.data;
  const uid = DicomMetaDictionary.uid();
  const date = now.toISOString().slice(0, 10).replaceAll('-', '');
  const time = now.toISOString().slice(11, 19).replaceAll(':', '');
  const report = {
    SOPClassUID: COMPREHENSIVE_SR,
    SOPInstanceUID: uid,
    PatientName: image.patientName,
    PatientID: image.patientId,
    PatientBirthDate: '',
    PatientSex: '',
    StudyInstanceUID: image.studyInstanceUid,
    StudyDate: '',
    StudyTime: '',
    ReferringPhysicianName: '',
    StudyID: '',
    AccessionNumber: '',
    Modality: 'SR',
    SeriesInstanceUID: DicomMetaDictionary.uid(),
    SeriesNumber: '99',
    Manufacturer: 'Pinpoint',
    InstanceNumber: '1',
    CompletionFlag: 'COMPLETE',
    VerificationFlag: 'UNVERIFIED',
    ContentDate: date,
    ContentTime: time,
    ValueType: 'CONTAINER',
    ConceptNameCodeSequence: code('T1', 'Biopsy target'),
    ContinuityOfContent: 'SEPARATE',
    ContentSequence: [
      {
        RelationshipType: 'CONTAINS',
        ValueType: 'NUM',
        ConceptNameCodeSequence: code('T2', 'Height above detector'),
        MeasuredValueSequence: [
          {
            NumericValue: Number(target.millimetres.toFixed(1)),
            MeasurementUnitsCodeSequence: [
              { CodeValue: 'mm', CodingSchemeDesignator: 'UCUM', CodeMeaning: 'millimeter' },
            ],
          },
        ],
      },
      {
        RelationshipType: 'CONTAINS',
        ValueType: 'SCOORD',
        ConceptNameCodeSequence: code('T3', 'Target'),
        GraphicType: 'POINT',
        GraphicData: [target.x, target.y],
        ContentSequence: [
          {
            RelationshipType: 'SELECTED FROM',
            ValueType: 'IMAGE',
            ReferencedSOPSequence: [
              {
                ReferencedSOPClassUID: image.sopClassUid,
                ReferencedSOPInstanceUID: image.sopInstanceUid,
                ReferencedFrameNumber: target.frame + 1,
              },
            ],
          },
        ],
      },
      {
        RelationshipType: 'CONTAINS',
        ValueType: 'TEXT',
        ConceptNameCodeSequence: code('T4', 'Method'),
        TextValue:
          'Height from a stereotactic pair simulated from the tomosynthesis frames, in an assumed geometry',
      },
    ],
  };
  const meta = {
    FileMetaInformationVersion: new Uint8Array([0, 1]).buffer,
    MediaStorageSOPClassUID: COMPREHENSIVE_SR,
    MediaStorageSOPInstanceUID: uid,
    TransferSyntaxUID: EXPLICIT_LITTLE_ENDIAN,
    ImplementationClassUID: '2.25.180930104838212512049216315786563406336',
  };
  const file = new DicomDict(DicomMetaDictionary.denaturalizeDataset(meta));
  file.dict = DicomMetaDictionary.denaturalizeDataset(report);
  return file.write();
}
