// Validate - data quality tests for admissions data
import { 
  AdmissionCycleSchema, 
  EligibilityRuleSchema, 
  DocumentRequirementSchema,
  ApplicationProcessSchema,
  AggregateFormulaSchema,
  FeeStructureSchema,
  ScholarshipSchema,
  MeritRecordSchema,
  EntryTestCycleSchema,
  DeadlineSchema 
} from '@raahnuma/schema';

export const validators = {
  admissionCycle: AdmissionCycleSchema,
  eligibilityRule: EligibilityRuleSchema,
  documentRequirement: DocumentRequirementSchema,
  applicationProcess: ApplicationProcessSchema,
  aggregateFormula: AggregateFormulaSchema,
  feeStructure: FeeStructureSchema,
  scholarship: ScholarshipSchema,
  meritRecord: MeritRecordSchema,
  entryTestCycle: EntryTestCycleSchema,
  deadline: DeadlineSchema,
};

export interface ValidationResult {
  valid: boolean;
  errors: Array<{ entity: string; field: string; message: string }>;
}

type DataRecord = Record<string, unknown>;

function asRecord(value: unknown): DataRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as DataRecord
    : {};
}

export function validateEntity(
  entityType: keyof typeof validators,
  data: unknown
): ValidationResult {
  const schema = validators[entityType];
  const result = schema.safeParse(data);
  
  if (result.success) {
    return { valid: true, errors: [] };
  }
  
  return {
    valid: false,
    errors: result.error.issues.map(e => ({
      entity: entityType,
      field: e.path.join('.'),
      message: e.message,
    })),
  };
}

export function validateAllData(data: Record<string, unknown[]>): ValidationResult {
  const allErrors: ValidationResult['errors'] = [];
  
  for (const [entityType, entities] of Object.entries(data)) {
    if (!Object.hasOwn(validators, entityType)) {
      allErrors.push({ entity: entityType, field: '', message: 'Unknown entity type' });
      continue;
    }

    const schema = validators[entityType as keyof typeof validators];
    for (const entity of entities) {
      const result = schema.safeParse(entity);
      if (!result.success) {
        allErrors.push(...result.error.issues.map(e => ({
          entity: entityType,
          field: e.path.join('.'),
          message: e.message,
        })));
      }
    }
  }
  
  return {
    valid: allErrors.length === 0,
    errors: allErrors,
  };
}

// Data quality tests
export function runDataQualityTests(data: Record<string, unknown[]>): {
  passed: boolean;
  results: Array<{ test: string; passed: boolean; details?: string }>;
} {
  const results: Array<{ test: string; passed: boolean; details?: string }> = [];
  
  // Test: Dates are valid ISO
  const deadlineTest = testDeadlineDates(data.deadline || []);
  results.push(deadlineTest);
  
  // Test: Fee amounts positive
  const feeTest = testFeeAmounts(data.feeStructure || []);
  results.push(feeTest);
  
  // Test: Merit values in scale
  const meritTest = testMeritValues(data.meritRecord || []);
  results.push(meritTest);
  
  // Test: No personal data in merit
  const piiTest = testNoPIIInMerit(data.meritRecord || []);
  results.push(piiTest);
  
  // Test: Aggregate weights sum
  const formulaTest = testFormulaWeights(data.aggregateFormula || []);
  results.push(formulaTest);
  
  // Test: Expected dates have derived_from
  const expectedTest = testExpectedDates(data.deadline || []);
  results.push(expectedTest);
  
  const passed = results.every(r => r.passed);
  
  return { passed, results };
}

function testDeadlineDates(deadlines: unknown[]): { test: string; passed: boolean; details?: string } {
  for (const value of deadlines) {
    const deadline = asRecord(value);
    for (const field of ['date', 'range_end'] as const) {
      const date = deadline[field];
      if (date !== undefined && date !== null && (typeof date !== 'string' || isNaN(Date.parse(date)))) {
        return { test: 'Deadline dates valid ISO', passed: false, details: `Invalid ${field}: ${String(date)}` };
      }
    }
  }
  return { test: 'Deadline dates valid ISO', passed: true };
}

function testFeeAmounts(fees: unknown[]): { test: string; passed: boolean; details?: string } {
  for (const value of fees) {
    const items = asRecord(value).items;
    if (!Array.isArray(items)) continue;
    for (const rawItem of items) {
      const item = asRecord(rawItem);
      if (typeof item.amount !== 'number' || item.amount <= 0) {
        return { test: 'Fee amounts positive', passed: false, details: `Non-positive amount: ${String(item.amount)}` };
      }
      if (!item.currency || !item.per) {
        return { test: 'Fee amounts have currency and period', passed: false, details: 'Missing currency or period' };
      }
    }
  }
  return { test: 'Fee amounts positive', passed: true };
}

function testMeritValues(merits: unknown[]): { test: string; passed: boolean; details?: string } {
  for (const value of merits) {
    const merit = asRecord(value);
    const scale = typeof merit.scale_max === 'number' ? merit.scale_max : 100;
    const aggregate = merit.closing_aggregate;
    if (typeof aggregate === 'number' && (aggregate < 0 || aggregate > scale)) {
      return { test: 'Merit values in scale', passed: false, details: `Value ${aggregate} out of scale ${scale}` };
    }
  }
  return { test: 'Merit values in scale', passed: true };
}

function testNoPIIInMerit(merits: unknown[]): { test: string; passed: boolean; details?: string } {
  // Check for name-like, roll-number-like, CNIC-like patterns in note and candidate fields
  const piiPatterns = [
    /\b\d{5}-\d{7}-\d\b/, // CNIC
    /\b\d{6,}\b/, // Roll numbers
  ];
  
  for (const value of merits) {
    const merit = asRecord(value);
    const textToCheck = [
      merit.note,
      merit.formula_ref,
      merit.student_name,
      merit.candidate_name,
      merit.roll_no,
    ].filter(Boolean).map(String).join(' ');

    for (const pattern of piiPatterns) {
      if (pattern.test(textToCheck)) {
        return { test: 'No PII in merit records', passed: false, details: 'Potential PII detected' };
      }
    }
    if (typeof merit.note === 'string' && /\b(?:student|candidate|name)\s*[:=]\s*[A-Z][a-z]+/i.test(merit.note)) {
      return { test: 'No PII in merit records', passed: false, details: 'Potential PII detected' };
    }
  }
  return { test: 'No PII in merit records', passed: true };
}

function testFormulaWeights(formulas: unknown[]): { test: string; passed: boolean; details?: string } {
  for (const value of formulas) {
    const components = asRecord(value).components;
    if (!Array.isArray(components)) continue;
    const sum = components.reduce((total: number, rawComponent) => {
      const weight = asRecord(rawComponent).weight;
      return total + (typeof weight === 'number' ? weight : 0);
    }, 0);
    if (Math.abs(sum - 100) > 0.01) {
      return { test: 'Aggregate formula weights sum to 100', passed: false, details: `Sum: ${sum}` };
    }
  }
  return { test: 'Aggregate formula weights sum to 100', passed: true };
}

function testExpectedDates(deadlines: unknown[]): { test: string; passed: boolean; details?: string } {
  for (const value of deadlines) {
    const deadline = asRecord(value);
    if (deadline.certainty === 'expected' && !deadline.derived_from) {
      return { test: 'Expected dates have derived_from', passed: false, details: `Missing derived_from for ${String(deadline.type)}` };
    }
  }
  return { test: 'Expected dates have derived_from', passed: true };
}