# Data Templates

This directory contains CSV templates for manual data entry. Each template corresponds to an entity in the admissions data model.

## Templates

- `universities.csv` - University/campus information
- `programs.csv` - Program offerings per university
- `admission_cycles.csv` - Admission cycles per program
- `eligibility_rules.csv` - Structured eligibility rules
- `document_requirements.csv` - Required documents
- `application_process.csv` - Application process steps
- `aggregate_formulas.csv` - Merit aggregate formulas
- `fee_structures.csv` - Itemized fees per seat type
- `scholarships.csv` - Scholarship information
- `merit_records.csv` - Historical merit cutoffs
- `entry_tests.csv` - Entry test information
- `entry_test_cycles.csv` - Test cycles per year
- `deadlines.csv` - Deadlines with certainty labels

## Usage

1. Fill in templates from official sources
2. Run validation script: `npm run validate --workspace=@raahnuma/pipeline`
3. Convert to JSON: `npm run csv-to-json --workspace=@raahnuma/pipeline`
4. Create pull request for review

## Validation Rules

- Every row must have `source_url`, `source_title`, `retrieved_on`
- Tier A programs require two-person verification
- Dates must be valid ISO format
- Fee amounts must be positive numbers with currency
- Merit values within declared scale
- No personal data in merit records