// Scoring engine - pure functions, deterministic
import { Career, CareerProfile } from '@raahnuma/schema';
import { ENGINE_VERSION } from './index';

type AssessmentAnswers = Record<string, string>;

interface ComponentAvailability {
  interest: boolean;
  aptitude: boolean;
  workstyle: boolean;
  values: boolean;
  tryout: boolean;
}

export interface ScoredCareer {
  career: Career;
  profile: CareerProfile;
  fit: number;
  label: 'strong' | 'moderate' | 'weak';
  byComponent: {
    interest: number;
    aptitude: number;
    workstyle: number;
    values: number;
    tryout: number | null;
  };
  byDimension: Record<string, number>;
  strengths: string[];
  gaps: string[];
  nextSteps: string[];
  eligibility: 'direct' | 'bridge_needed' | 'check_official_rules';
}

export interface EngineOutput {
  engine_version: string;
  ranked: ScoredCareer[];
  top3: string[];
  shortlist: string[];
  flags: {
    insufficient_data: boolean;
    straight_lining: boolean;
    aptitude_at_chance: string[];
  };
  disclaimers: string[];
}

export function normalizeLikert5(value: number): number {
  return ((value - 1) / 4) * 100;
}

export function normalizeLikert4(value: number): number {
  return ((value - 1) / 3) * 100;
}

export function normalizeReverse5(value: number): number {
  return normalizeLikert5(6 - value);
}

export function normalizeReverse4(value: number): number {
  return normalizeLikert4(5 - value);
}

export function calculateInterestScores(answers: AssessmentAnswers): Record<string, number> {
  const types = ['R', 'I', 'A', 'S', 'E', 'C'];
  const scores: Record<string, number> = {};
  
  for (const type of types) {
    const items = Object.entries(answers)
      .filter(([id]) => id.startsWith(`INT-${type}`))
      .map(([, val]) => normalizeLikert5(parseInt(val, 10)));
    
    scores[type] = items.length > 0 
      ? items.reduce((a: number, b: number) => a + b, 0) / items.length 
      : 0;
  }
  
  return scores;
}

export function calculateAptitudeScores(answers: AssessmentAnswers): Record<string, number> {
  const subscales = ['num', 'log', 'ver', 'spa'];
  const scores: Record<string, number> = {};
  
  for (const sub of subscales) {
    const items = Object.entries(answers)
      .filter(([id]) => id.startsWith(`APT-${sub.toUpperCase()}`))
      .map(([, val]) => val === 'correct' ? 1 : 0);
    
    scores[sub] = items.length > 0
      ? (items.reduce((a: number, b: number) => a + b, 0) / items.length) * 100
      : 0;
  }
  
  return scores;
}

export function calculateWorkstyleScores(answers: AssessmentAnswers): Record<string, number> {
  const traits = ['focus', 'persistence', 'structure', 'ambiguity', 'collaboration', 'communication', 'pressure', 'handson'];
  const scores: Record<string, number> = {};
  
  for (const trait of traits) {
    const val = answers[`WS-${trait.toUpperCase()}`];
    scores[trait] = val !== undefined ? normalizeLikert4(parseInt(val, 10)) : 0;
  }
  
  return scores;
}

export function calculateValuesScores(answers: AssessmentAnswers): Record<string, number> {
  const axes = ['pay', 'security', 'calm', 'creativity', 'structure', 'impact', 'challenge', 'flexibility', 'routine', 'abroad', 'home'];
  const counts: Record<string, number> = {};
  
  for (const axis of axes) {
    counts[axis] = 0;
  }
  
  for (let i = 1; i <= 6; i++) {
    const val = answers[`VAL-${String(i).padStart(2, '0')}`];
    if (val) {
      const chosen = val === '1' ? ['pay', 'security', 'creativity', 'impact', 'flexibility', 'abroad'][i - 1]
        : ['calm', 'challenge', 'structure', 'challenge', 'routine', 'home'][i - 1];
      counts[chosen] = (counts[chosen] || 0) + 1;
    }
  }
  
  const scores: Record<string, number> = {};
  for (const [axis, count] of Object.entries(counts)) {
    scores[axis] = (count / 6) * 100;
  }
  
  return scores;
}

export function calculateTryoutScores(answers: AssessmentAnswers): Record<string, number> {
  const families = ['software', 'data', 'hardware'];
  const scores: Record<string, number> = {};
  
  for (const family of families) {
    const items = Object.entries(answers)
      .filter(([id]) => id.startsWith(`TRY-`) && id.includes(family))
      .map(([, val]) => val === 'correct' ? 1 : 0);
    
    scores[family] = items.length > 0
      ? (items.reduce((a: number, b: number) => a + b, 0) / items.length) * 100
      : 0;
  }
  
  return scores;
}

export function scoreCareer(
  career: Career,
  profile: CareerProfile,
  interestScores: Record<string, number>,
  aptitudeScores: Record<string, number>,
  workstyleScores: Record<string, number>,
  valuesScores: Record<string, number>,
  tryoutScores: Record<string, number>,
  availability: ComponentAvailability = { interest: true, aptitude: true, workstyle: true, values: true, tryout: true }
): ScoredCareer {
  // Interest component
  const interest = 
    profile.interest_w.R * (interestScores.R || 0) +
    profile.interest_w.I * (interestScores.I || 0) +
    profile.interest_w.A * (interestScores.A || 0) +
    profile.interest_w.S * (interestScores.S || 0) +
    profile.interest_w.E * (interestScores.E || 0) +
    profile.interest_w.C * (interestScores.C || 0);

  // Aptitude component
  const aptitude = 
    profile.aptitude_w.num * (aptitudeScores.num || 0) +
    profile.aptitude_w.log * (aptitudeScores.log || 0) +
    profile.aptitude_w.ver * (aptitudeScores.ver || 0) +
    profile.aptitude_w.spa * (aptitudeScores.spa || 0);

  // Workstyle component
  const workstyle = 
    profile.trait_w.focus * (workstyleScores.focus || 0) +
    profile.trait_w.persistence * (workstyleScores.persistence || 0) +
    profile.trait_w.structure * (workstyleScores.structure || 0) +
    profile.trait_w.ambiguity * (workstyleScores.ambiguity || 0) +
    profile.trait_w.collaboration * (workstyleScores.collaboration || 0) +
    profile.trait_w.communication * (workstyleScores.communication || 0) +
    profile.trait_w.pressure * (workstyleScores.pressure || 0) +
    profile.trait_w.handson * (workstyleScores.handson || 0);

  // Values component
  const chosenAxes = Object.entries(valuesScores)
    .filter(([, score]) => score > 0)
    .map(([axis]) => axis);
  const values = 100 * chosenAxes.filter(ax => profile.value_tags.includes(ax)).length / 6;

  // Tryout component
  const tryoutFamilies = availability.tryout ? profile.tryout_families : [];
  const tryout = tryoutFamilies.length > 0
    ? tryoutFamilies.reduce((sum: number, f: string) => sum + (tryoutScores[f] || 0), 0) / tryoutFamilies.length
    : null;

  // Component weights (default)
  const weights = {
    interest: 0.30,
    aptitude: 0.30,
    workstyle: 0.15,
    values: 0.10,
    tryout: 0.15,
  };

  // Renormalize for available components
  const available = { ...availability, tryout: availability.tryout && tryout !== null };
  
  const totalWeight = Object.entries(weights)
    .filter(([k]) => available[k as keyof typeof available])
    .reduce((sum: number, [, w]: [string, number]) => sum + w, 0);

  const fit = Math.round(
    (weights.interest * interest +
     weights.aptitude * aptitude +
     weights.workstyle * workstyle +
     weights.values * values +
     (tryout !== null ? weights.tryout * tryout : 0)) / totalWeight
  );

  const label = fit >= 75 ? 'strong' : fit >= 55 ? 'moderate' : 'weak';

  // Strengths and gaps (dimensions with weight >= 0.15)
  const dimensionScores = {
    ...interestScores,
    ...aptitudeScores,
    ...workstyleScores,
  };
  
  const strengths: string[] = [];
  const gaps: string[] = [];
  
  // This would use profile.strength_text and profile.gap_text templates
  // Simplified for now
  for (const [dim, weight] of Object.entries({
    ...profile.interest_w,
    ...profile.aptitude_w,
    ...profile.trait_w,
  })) {
    if (weight >= 0.15) {
      const score = dimensionScores[dim] || 0;
      if (score >= 70) strengths.push(dim);
      if (score < 50) gaps.push(dim);
    }
  }

  const eligibility: 'direct' | 'bridge_needed' | 'check_official_rules' = 'check_official_rules';

  return {
    career,
    profile,
    fit,
    label,
    byComponent: { interest, aptitude, workstyle, values, tryout },
    byDimension: dimensionScores,
    strengths,
    gaps,
    nextSteps: career.pathways?.map(p => p.description) || [],
    eligibility,
  };
}

export function runEngine(
  careers: Career[],
  profiles: CareerProfile[],
  answers: AssessmentAnswers
): EngineOutput {
  const profileMap = new Map(profiles.map(p => [p.career_id, p]));
  
  const interestScores = calculateInterestScores(answers);
  const aptitudeScores = calculateAptitudeScores(answers);
  const workstyleScores = calculateWorkstyleScores(answers);
  const valuesScores = calculateValuesScores(answers);
  const tryoutScores = calculateTryoutScores(answers);

  const answerIds = Object.keys(answers);
  const answeredFamilies = new Set(
    answerIds
      .filter(id => id.startsWith('TRY-'))
      .map(id => ['software', 'data', 'hardware'].find(family => id.includes(family)))
      .filter((family): family is string => family !== undefined)
  );
  const availability = {
    interest: answerIds.some(id => id.startsWith('INT-')),
    aptitude: answerIds.some(id => id.startsWith('APT-')),
    workstyle: answerIds.some(id => id.startsWith('WS-')),
    values: answerIds.some(id => id.startsWith('VAL-')),
  };

  const scored = careers
    .filter(c => profileMap.has(c.id))
    .map(c => scoreCareer(
      c,
      profileMap.get(c.id)!,
      interestScores,
      aptitudeScores,
      workstyleScores,
      valuesScores,
      tryoutScores,
      { ...availability, tryout: profileMap.get(c.id)!.tryout_families.some(family => answeredFamilies.has(family)) }
    ))
    .filter(s => s.fit > 0)
    .sort((a, b) => b.fit - a.fit || a.career.id.localeCompare(b.career.id));

  const top8 = scored.slice(0, 8);
  const top3 = top8.slice(0, 3).map(s => s.career.id);

  // Quality flags
  const answeredCount = Object.keys(answers).length;
  const totalQuestions = 48; // Total questions in v1
  const insufficient_data = answeredCount < totalQuestions * 0.7;
  
  const interestAnswers = Object.entries(answers).filter(([id]) => id.startsWith('INT-'));
  const straight_lining = interestAnswers.length > 0 && 
    new Set(interestAnswers.map(([, v]) => v)).size < 3;

  const aptitude_at_chance: string[] = [];
  for (const [sub, score] of Object.entries(aptitudeScores)) {
    const attempted = answerIds.filter(id => id.startsWith(`APT-${sub.toUpperCase()}`)).length;
    if (attempted >= 3 && score <= 33) {
      aptitude_at_chance.push(sub);
    }
  }

  return {
    engine_version: ENGINE_VERSION,
    ranked: top8,
    top3,
    shortlist: top8.map(s => s.career.id),
    flags: { insufficient_data, straight_lining, aptitude_at_chance },
    disclaimers: [
      'These are suggestions based on your answers, not a verdict.',
      'Confirm all details — fees, deadlines, eligibility, merit — on official university websites.',
    ],
  };
}