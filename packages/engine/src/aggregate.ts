// Aggregate calculator - pure deterministic
import { AggregateFormula, MeritRecord } from '@raahnuma/schema';

export interface AggregateInput {
  matricPercent: number;
  interPercent: number;
  testScore?: number;
  adjustmentFlags?: string[];
}

export interface AggregateBreakdown {
  component: string;
  source: string;
  weight: number;
  studentScore: number;
  maxScore: number;
  weightedScore: number;
}

export interface AggregateResult {
  aggregate: number;
  breakdown: AggregateBreakdown[];
  formula: AggregateFormula;
}

export interface MeritComparison {
  comparison: 'above' | 'within_range' | 'below' | 'no_history';
  margin: number;
  records: MeritRecord[];
}

export function calculateAggregate(
  formula: AggregateFormula,
  input: AggregateInput
): AggregateResult {
  if (!formula || formula.components.length === 0) {
    throw new Error('Formula is unverified or incomplete');
  }

  const breakdown: AggregateBreakdown[] = [];
  let totalWeighted = 0;

  for (const component of formula.components) {
    let studentScore = 0;
    const maxScore = component.max_marks || 100;

    switch (component.source) {
      case 'matric':
        studentScore = (input.matricPercent / 100) * maxScore;
        break;
      case 'inter':
        studentScore = (input.interPercent / 100) * maxScore;
        break;
      case 'test':
        studentScore = input.testScore || 0;
        break;
      default:
        studentScore = 0;
    }

    // Apply adjustments
    for (const adj of formula.adjustments || []) {
      if (input.adjustmentFlags?.includes(adj.condition)) {
        studentScore += adj.value;
      }
    }

    // Clamp to max
    studentScore = Math.min(studentScore, maxScore);

    const weightedScore = (studentScore / maxScore) * component.weight;
    totalWeighted += weightedScore;

    breakdown.push({
      component: component.name,
      source: component.source,
      weight: component.weight,
      studentScore: Math.round(studentScore),
      maxScore,
      weightedScore: Math.round(weightedScore * 100) / 100,
    });
  }

  // Apply rounding
  let aggregate = totalWeighted;
  switch (formula.rounding) {
    case 'nearest':
      aggregate = Math.round(aggregate);
      break;
    case 'down':
      aggregate = Math.floor(aggregate);
      break;
    case 'up':
      aggregate = Math.ceil(aggregate);
      break;
  }

  return { aggregate, breakdown, formula };
}

export function compareWithMerit(
  aggregate: number,
  meritRecords: MeritRecord[],
  marginPercent = 5
): MeritComparison {
  if (meritRecords.length === 0) {
    return { comparison: 'no_history', margin: 0, records: [] };
  }

  const latest = meritRecords[0];
  const scale = latest.scale_max || 100;
  const latestClosing = latest.closing_aggregate;
  const margin = scale * (marginPercent / 100);

  let comparison: MeritComparison['comparison'];
  
  if (aggregate >= latestClosing) {
    comparison = 'above';
  } else if (aggregate >= latestClosing - margin) {
    comparison = 'within_range';
  } else {
    comparison = 'below';
  }

  return { comparison, margin, records: meritRecords };
}

export function formatComparisonText(comparison: MeritComparison): string {
  const base = 'This is history, not a prediction. Merit changes every year.';
  
  switch (comparison.comparison) {
    case 'above':
      return `Your aggregate is above the last closing merit. ${base}`;
    case 'within_range':
      return `Your aggregate is within the range of recent closing merits. ${base}`;
    case 'below':
      return `Your aggregate is below the last closing merit. ${base}`;
    default:
      return `No merit history available for this program. ${base}`;
  }
}