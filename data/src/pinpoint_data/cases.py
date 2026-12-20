"""The studies served by the app, all from the Duke Breast Cancer Screening DBT collection.

They are the only studies of the collection that have all four views in the Imaging Data Commons
and at least one annotated lesion.
"""

COLLECTION = "breast_cancer_screening_dbt"
STUDIES = ("DBT-S01986", "DBT-S00310", "DBT-S01259")

_TCIA = "https://www.cancerimagingarchive.net/wp-content/uploads"
BOX_TABLES = tuple(
    f"{_TCIA}/{name}"
    for name in (
        "BCS-DBT-boxes-train-v2.csv",
        "BCS-DBT-boxes-validation-v2-PHASE-2-Jan-2024.csv",
        "BCS-DBT-boxes-test-v2-PHASE-2-Jan-2024.csv",
    )
)
PATH_TABLES = tuple(
    f"{_TCIA}/{name}"
    for name in (
        "BCS-DBT-file-paths-train-v2.csv",
        "BCS-DBT-file-paths-validation-v2.csv",
        "BCS-DBT-file-paths-test-v2.csv",
    )
)
