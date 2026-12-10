// Alternatives engine - deterministic computation
import { Career, Degree, AlternativeEdge } from '@raahnuma/schema';

export function computeCareerSimilarity(_careerA: Career, _careerB: Career): number {
  // Cosine similarity of profile vectors
  // Placeholder implementation
  return 0.5;
}

export function computeCareerAlternatives(
  _career: Career,
  _allCareers: Career[],
  _studentProfile: { eligibility: 'direct' | 'bridge_needed' | 'check_official_rules' }
): AlternativeEdge[] {
  // Compute alternatives using formula:
  // career_alt_score = 0.50*sim + 0.20*same_domain + 0.15*jaccard(related_degrees) + 0.15*feasibility
  // Placeholder implementation
  return [];
}

export function computeDegreeAlternatives(
  _degree: Degree,
  _allDegrees: Degree[],
  _studentProfile: { eligibility: 'direct' | 'bridge_needed' | 'check_official_rules' }
): AlternativeEdge[] {
  // degree_alt_score = 0.40*jaccard(related_careers) + 0.30*same_domain_and_level + 0.20*entry_feasibility + 0.10*shared_skills
  // Placeholder implementation
  return [];
}

export function getCuratedAlternatives(_entityType: 'career' | 'degree', _entityId: string): AlternativeEdge[] {
  // Return curated edges from content
  // Placeholder implementation
  return [];
}

export function mergeAlternatives(
  computed: AlternativeEdge[],
  curated: AlternativeEdge[]
): AlternativeEdge[] {
  // Curated edges take precedence
  const curatedIds = new Set(curated.map(e => `${e.from_type}:${e.from_id}:${e.to_type}:${e.to_id}`));
  const filteredComputed = computed.filter(e => !curatedIds.has(`${e.from_type}:${e.from_id}:${e.to_type}:${e.to_id}`));
  return [...curated, ...filteredComputed];
}