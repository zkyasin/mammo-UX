# Test fixture

`fixture.dcm` holds three central frames of a 48 x 64 pixel region cut from one Duke Breast Cancer
Screening DBT view (study DBT-S01986, left CC), with its original header, written by
`pinpoint-data fixture` like the published cases. `fixture.u16` holds the same pixels as pydicom
decodes them from the source file: little-endian unsigned 16-bit values, frame by frame, row by row.

Source: Breast-Cancer-Screening-DBT, https://doi.org/10.7937/E4WT-CD02, CC BY-NC 4.0.
