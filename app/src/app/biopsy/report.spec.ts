import dcmjs from 'dcmjs';

import { ImageInfo } from '../dicom/image';
import { targetReport } from './report';

const image = {
  sopInstanceUid: '1.2.3.4',
  sopClassUid: '1.2.840.10008.5.1.4.1.1.13.1.3',
  studyInstanceUid: '1.2.3',
  patientId: 'DBT-P01152',
  patientName: 'DBT-P01152',
} as ImageInfo;

type Item = Record<string, unknown>;
/** dcmjs gives a value, or a sequence of one item, either bare or in an array. */
const all = (value: unknown) => [value].flat() as Item[];
const one = (value: unknown) => all(value)[0];

describe('targetReport', () => {
  it('writes a structured report that points at the frame of the target', () => {
    const buffer = targetReport(image, { x: 980.5, y: 1620.25, frame: 34, millimetres: 34.66 });
    const { DicomMessage, DicomMetaDictionary } = dcmjs.data;
    const sr = DicomMetaDictionary.naturalizeDataset(DicomMessage.readFile(buffer).dict);
    expect([sr['Modality'], sr['StudyInstanceUID']]).toEqual(['SR', '1.2.3']);
    const [height, point] = all(sr['ContentSequence']);
    expect(one(one(height['MeasuredValueSequence'])['NumericValue'])).toBe(34.7);
    expect(all(point['GraphicData'])).toEqual([980.5, 1620.25]);
    const reference = one(one(point['ContentSequence'])['ReferencedSOPSequence']);
    expect(reference['ReferencedSOPInstanceUID']).toBe('1.2.3.4');
    expect(one(reference['ReferencedFrameNumber'])).toBe(35);
  });
});
