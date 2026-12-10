import { expect, test } from '@playwright/test';

test('degree catalog exposes arts, medical, and natural science disciplines', async ({ page }) => {
  await page.goto('/degrees');

  await expect(page.getByRole('heading', { name: 'All degrees & fields', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Browse by field' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Arts & Humanities/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Medical & Health Sciences/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Natural Sciences/ }).first()).toBeVisible();

  for (const [query, name] of [
    ['Fine Arts', 'Fine Arts'],
    ['Nursing', 'Nursing'],
    ['Physics', 'Physics'],
    ['Business Administration', 'Business Administration'],
  ]) {
    await page.goto(`/degrees?q=${encodeURIComponent(query)}`);
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'View degree breakdown', exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'HEC source', exact: true }).first()).toBeVisible();
  }
});

test('degree API returns broad field counts and supports field filters', async ({ request }) => {
  const response = await request.get('/api/degrees');
  expect(response.ok()).toBe(true);
  const payload = await response.json();

  expect(payload.summary.catalogTotal).toBeGreaterThanOrEqual(100);
  for (const field of ['arts_humanities', 'medical_health', 'natural_sciences', 'business', 'engineering']) {
    expect(payload.fields.find((item: { id: string }) => item.id === field)?.count).toBeGreaterThan(0);
  }

  const medicalResponse = await request.get('/api/degrees?field=medical_health');
  expect(medicalResponse.ok()).toBe(true);
  const medical = await medicalResponse.json();
  expect(medical.summary.total).toBeGreaterThan(0);
  expect(medical.entries.every((entry: { field_id: string }) => entry.field_id === 'medical_health')).toBe(true);
});

test('canonical detail API and pages expose verified facts and honest empty states', async ({ page, request }) => {
  const firstResponse = await request.get('/api/degrees');
  expect(firstResponse.ok()).toBe(true);
  const first = await firstResponse.json();
  const entries: Array<{
    id: string;
    name: string;
    canonical_key?: string;
    has_verified_details: boolean;
    detail_status: string;
  }> = [...first.entries];
  for (let current = 2; current <= first.pagination.totalPages; current += 1) {
    const response = await request.get(`/api/degrees?page=${current}`);
    expect(response.ok()).toBe(true);
    entries.push(...(await response.json()).entries);
  }

  expect(new Set(entries.map(entry => entry.name)).size).toBe(entries.length);
  expect(new Set(entries.map(entry => entry.canonical_key ?? entry.id)).size).toBe(entries.length);
  const populated = entries.find(entry => entry.has_verified_details);
  expect(populated, 'At least one official curriculum document should yield verified facts.').toBeDefined();
  const detailResponse = await request.get(`/api/degrees/${encodeURIComponent(populated!.id)}`);
  expect(detailResponse.ok()).toBe(true);
  const detail = await detailResponse.json();
  expect(detail.discipline.id).toBe(populated!.id);
  expect(detail.details.some((item: { extraction_status: string; trust: { status: string; source_url: string | null } }) => (
    item.extraction_status === 'extracted' && item.trust.status === 'VERIFIED' && item.trust.source_url
  ))).toBe(true);

  const offerings: Array<{
    courses?: Array<{ code: string; credit_hours: number | null }>;
    fees?: Array<{ amount: number; source_url: string; last_verified: string }>;
    course_details_source_url?: string | null;
    course_details_last_verified?: string | null;
  }> = detail.offerings;
  for (const offering of offerings) {
    if (offering.courses?.length || offering.course_details_source_url) {
      expect(offering.course_details_source_url).toBeTruthy();
      expect(offering.course_details_last_verified).toBeTruthy();
    }
    for (const fee of offering.fees ?? []) {
      expect(fee.amount).toBeGreaterThanOrEqual(0);
      expect(fee.source_url).toMatch(/^https:\/\//);
      expect(fee.last_verified).toBeTruthy();
    }
  }

  await page.goto(`/degrees/${encodeURIComponent(populated!.id)}`);
  await expect(page.getByRole('heading', { name: populated!.name, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Degree breakdown' })).toBeVisible();
  await expect(page.getByText('Coverage note:', { exact: false })).toBeVisible();
  if (offerings.length > 0) {
    await expect(page.getByRole('heading', { name: 'University-published fee structure' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Official links' }).first()).toBeVisible();
  }
  if (offerings.some(offering => offering.courses?.length)) {
    await expect(page.getByRole('heading', { name: 'University-published course details' }).first()).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Credit hours' }).first()).toBeVisible();
  }
  if (offerings.some(offering => offering.fees?.length)) {
    await expect(page.getByRole('link', { name: 'Open fee source' }).first()).toHaveAttribute('target', '_blank');
  }

  const missing = entries.find(entry => !entry.has_verified_details);
  expect(missing).toBeDefined();
  await page.goto(`/degrees/${encodeURIComponent(missing!.id)}`);
  await expect(page.getByRole('heading', { name: missing!.name, exact: true })).toBeVisible();
  await expect(page.getByText(/Not stated by HEC|Not verified yet/).first()).toBeVisible();

  const unknown = await request.get('/api/degrees/curr_does_not_exist');
  expect(unknown.status()).toBe(404);
});

test('UET Business Administration publishes its official per-program fee with provenance', async ({ page, request }) => {
  const response = await request.get('/api/degrees/curr_business_administration');
  expect(response.ok()).toBe(true);
  const detail = await response.json();
  const uet = detail.offerings.find((item: {
    university: { id: string; name: string };
    offering: { discipline_id: string | null; fees?: Array<Record<string, unknown>> };
  }) => item.university.id === 'uet_lahore' && item.offering.discipline_id === 'curr_business_administration');

  expect(uet).toBeDefined();
  expect(uet!.offering.fees).toEqual(expect.arrayContaining([
    expect.objectContaining({
      label: 'Application Fee',
      amount: 3_000,
      currency: 'PKR',
      frequency: 'one_time',
      source_url: 'https://admission.uet.edu.pk/news/91',
    }),
  ]));

  await page.goto('/degrees/curr_business_administration');
  const card = page.getByRole('article')
    .filter({ has: page.getByRole('heading', { name: uet!.university.name, exact: true }) })
    .filter({ hasText: 'Business Administration' });
  await expect(card.getByRole('cell', { name: 'Application Fee', exact: true })).toBeVisible();
  await expect(card.getByRole('cell', { name: /3,000/ })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Open fee source', exact: true })).toHaveAttribute('href', 'https://admission.uet.edu.pk/news/91');
  await expect(card.getByRole('link', { name: 'Open fee source', exact: true })).toHaveAttribute('target', '_blank');
});

test('home, admissions, and compare link to the full degree catalog', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Degrees', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Browse All Degrees & Fields', exact: true })).toBeVisible();

  await page.goto('/admissions');
  await expect(page.getByRole('link', { name: 'Browse full degree catalog', exact: true })).toBeVisible();

  await page.goto('/compare');
  await expect(page.getByRole('link', { name: /Browse all .*HEC degree disciplines across every field/ })).toBeVisible();
});
