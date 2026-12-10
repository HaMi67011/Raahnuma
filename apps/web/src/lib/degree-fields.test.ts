import { describe, expect, it } from 'vitest';
import { classifyDegreeField, DEGREE_FIELDS } from './degree-fields';

describe('degree field classification', () => {
  it.each([
    ['Fine Arts', 'arts_humanities'],
    ['Urdu', 'arts_humanities'],
    ['History', 'arts_humanities'],
    ['Nursing', 'medical_health'],
    ['Allied Health Sciences', 'medical_health'],
    ['Doctor of Pharmacy', 'medical_health'],
    ['BDS', 'medical_health'],
    ['Physics', 'natural_sciences'],
    ['Biochemistry', 'natural_sciences'],
    ['Environmental Science', 'natural_sciences'],
    ['Computer Science', 'computing'],
    ['Cyber Security', 'computing'],
    ['Civil Engineering', 'engineering'],
    ['Biomedical Engineering', 'engineering'],
    ['Business Administration', 'business'],
    ['Agricultural Economics', 'agriculture'],
    ['Education', 'education'],
    ['Mass Communication', 'media_communications'],
    ['Architecture', 'architecture_design'],
    ['Law', 'law'],
    ['Curriculum of LLB', 'law'],
    ['Psychology', 'social_sciences'],
    ['Pakistan Studies', 'social_sciences'],
    ['Peace & Conflict Studies', 'social_sciences'],
    ['DVM', 'medical_health'],
    ['Doctor of Physical Therapy', 'medical_health'],
    ['Midwifery', 'medical_health'],
    ['Physiology', 'medical_health'],
    ['Crop Physiology', 'agriculture'],
    ['Plant Pathology', 'agriculture'],
    ['Marine Sciences', 'natural_sciences'],
    ['Space Sciences', 'natural_sciences'],
    ['Remote Sensing and GIS', 'natural_sciences'],
    ['M.Arch', 'architecture_design'],
    ['City & Regional Planning', 'architecture_design'],
    ['Petroleum & Gas Engg', 'engineering'],
    ['Telecommunication Systems', 'engineering'],
    ['B-Tech', 'engineering'],
    ['Punjabi', 'arts_humanities'],
    ['Tourism Hospitality', 'business'],
  ])('groups %s under %s', (name, field) => {
    expect(classifyDegreeField(name)).toBe(field);
  });

  it('keeps every browsing group stable and unique', () => {
    const ids = DEGREE_FIELDS.map(field => field.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('arts_humanities');
    expect(ids).toContain('medical_health');
    expect(ids).toContain('natural_sciences');
  });
});
