import { z } from 'zod';
import type { Career, CareerProfile } from '@raahnuma/schema';
import { loadContent } from '@raahnuma/content';
import type { EngineOutput, ScoredCareer } from '@raahnuma/engine';

const StoredResultSchema = z.object({
  sessionId: z.string(),
  mode: z.enum(['explore', 'verify']),
  engineResult: z.object({
    engine_version: z.string(),
    ranked: z.array(z.object({
      career_id: z.string(),
      fit: z.number(),
      label: z.enum(['strong', 'moderate', 'weak']),
      by_component: z.object({
        interest: z.number(), aptitude: z.number(), workstyle: z.number(), values: z.number(), tryout: z.number().nullable(),
      }),
      by_dimension: z.record(z.string(), z.number()),
      strengths: z.array(z.string()),
      gaps: z.array(z.string()),
      next_steps: z.array(z.string()),
      eligibility: z.enum(['direct', 'bridge_needed', 'check_official_rules']),
    })),
    top3: z.array(z.string()),
    shortlist: z.array(z.string()),
    flags: z.object({ insufficient_data: z.boolean(), straight_lining: z.boolean(), aptitude_at_chance: z.array(z.string()) }),
    disclaimers: z.array(z.string()),
  }),
});

export interface StoredAssessmentResult {
  sessionId: string;
  mode: 'explore' | 'verify';
  engineResult: Omit<EngineOutput, 'ranked'> & {
    ranked: Array<{
      career_id: string;
      fit: number;
      label: ScoredCareer['label'];
      by_component: ScoredCareer['byComponent'];
      by_dimension: Record<string, number>;
      strengths: string[];
      gaps: string[];
      next_steps: string[];
      eligibility: ScoredCareer['eligibility'];
    }>;
  };
}

export async function hydrateResult(result: StoredAssessmentResult): Promise<EngineOutput> {
  const content = await loadContent();
  const careers = new Map<string, Career>(content.careers.map(career => [career.id, career]));
  const profiles = new Map<string, CareerProfile>(content.careerProfiles.map(profile => [profile.career_id, profile]));
  const ranked: ScoredCareer[] = [];

  for (const item of result.engineResult.ranked) {
    const career = careers.get(item.career_id);
    const profile = profiles.get(item.career_id);
    if (!career || !profile) continue;
    ranked.push({
      career,
      profile,
      fit: item.fit,
      label: item.label,
      byComponent: item.by_component,
      byDimension: item.by_dimension,
      strengths: item.strengths,
      gaps: item.gaps,
      nextSteps: item.next_steps,
      eligibility: item.eligibility,
    });
  }

  return { ...result.engineResult, ranked };
}

export async function parseStoredResult(raw: string | null): Promise<StoredAssessmentResult | null> {
  if (!raw) return null;
  try {
    const parsed = StoredResultSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data as StoredAssessmentResult : null;
  } catch {
    return null;
  }
}
