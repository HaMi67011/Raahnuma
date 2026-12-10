// @raahnuma/content - Content loader with build-time validation
import type { Career, Degree, University, EntryTest, Domain, CareerProfile } from '@raahnuma/schema';
import { seedCareers, seedDegrees, seedUniversities, seedEntryTests, seedDomains, seedCareerProfiles } from './seed';

export interface ContentCollections {
  careers: Career[];
  degrees: Degree[];
  universities: University[];
  entryTests: EntryTest[];
  domains: Domain[];
  careerProfiles: CareerProfile[];
}

export async function loadContent(): Promise<ContentCollections> {
  return {
    careers: seedCareers,
    degrees: seedDegrees,
    universities: seedUniversities,
    entryTests: seedEntryTests,
    domains: seedDomains,
    careerProfiles: seedCareerProfiles,
  };
}

export * from './questions';
export * from './verify';
export { seedCareers, seedDegrees, seedUniversities, seedEntryTests, seedDomains, seedCareerProfiles } from './seed';

export function getCareerById(collections: ContentCollections, id: string): Career | undefined {
  return collections.careers.find(c => c.id === id);
}

export function getDegreeById(collections: ContentCollections, id: string): Degree | undefined {
  return collections.degrees.find(d => d.id === id);
}

export function getUniversityById(collections: ContentCollections, id: string): University | undefined {
  return collections.universities.find(u => u.id === id);
}

export function getProgramsForUniversity(
  _collections: ContentCollections,
  _universityId: string
): Degree[] {
  // Seed data has no program offerings; callers should use university admissions links.
  return [];
}

export function getCareersByDomain(collections: ContentCollections, domainId: string): Career[] {
  return collections.careers.filter(c => c.field_id === domainId);
}