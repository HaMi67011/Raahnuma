// Eligibility checker
import { Career, EligibilityRule } from '@raahnuma/schema';

export type EligibilityResult = 'meets' | 'may_not_meet' | 'unknown';

export interface EligibilityCheck {
  rule: EligibilityRule;
  result: EligibilityResult;
  reason: string;
}

export function checkEligibility(
  career: Career,
  fscGroup: string,
  rules: EligibilityRule[]
): EligibilityCheck[] {
  return rules.map(rule => {
    // Placeholder implementation
    return {
      rule,
      result: 'unknown' as EligibilityResult,
      reason: 'Eligibility checking not yet implemented',
    };
  });
}

export function getOverallEligibility(
  checks: EligibilityCheck[]
): 'direct' | 'bridge_needed' | 'check_official_rules' {
  if (checks.some(c => c.result === 'may_not_meet')) return 'bridge_needed';
  if (checks.some(c => c.result === 'unknown')) return 'check_official_rules';
  return 'direct';
}