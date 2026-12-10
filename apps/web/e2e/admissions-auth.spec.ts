import { expect, test } from '@playwright/test';

test('admissions catalog renders generated HEC records, source health, and disclaimers', async ({ page, request }) => {
  await page.goto('/admissions?q=NUST');

  await expect(page.getByRole('heading', { name: 'Admissions catalog', exact: true })).toBeVisible();
  await expect(page.getByText('Official-source pipeline', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'HEC university recognition catalog' })).toBeVisible();
  await expect(page.getByText(/HEC university recognition is distinct from admission cutoffs/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Official source health' })).toBeVisible();
  await expect(page.getByText(/NUST/).first()).toBeVisible();

  const response = await request.get('/api/admissions?q=NUST');
  expect(response.ok()).toBe(true);
  const payload = await response.json();
  expect(payload.summary.universities).toBeGreaterThan(0);
  expect(payload.sources.length).toBeGreaterThan(0);
});

test('official NUST and UET admissions dates render with evidence links', async ({ page, request }) => {
  const cases: Array<{
    apiUrl: string;
    pageUrl: string;
    programQuery: string;
    deadlines: Array<[string, string]>;
    sourcePattern: RegExp;
  }> = [
    {
      apiUrl: '/api/admissions?university=nust&q=Food%20Science',
      pageUrl: '/admissions?university=nust&q=Food%20Science',
      programQuery: 'food science',
      deadlines: [
        ['test_registration_close', '2026-11-18T19:00:00.000Z'],
        ['application_open', '2027-04-19T19:00:00.000Z'],
        ['application_close', '2027-07-24T19:00:00.000Z'],
      ],
      sourcePattern: /^https:\/\/(?:ugadmissions\.)?nust\.edu\.pk\//,
    },
    {
      apiUrl: '/api/admissions?university=uet_lahore&q=Business%20Administration',
      pageUrl: '/admissions?university=uet_lahore&q=Business%20Administration',
      programQuery: 'business administration',
      deadlines: [
        ['application_open', '2026-11-15T19:00:00.000Z'],
        ['application_close', '2026-12-20T19:00:00.000Z'],
        ['merit_list', '2027-01-11T19:00:00.000Z'],
        ['classes_start', '2027-01-31T19:00:00.000Z'],
      ],
      sourcePattern: /^https:\/\/admission\.uet\.edu\.pk\/news\/91$/,
    },
  ];

  for (const scenario of cases) {
    const response = await request.get(scenario.apiUrl);
    expect(response.ok()).toBe(true);
    const payload = await response.json();
    const program = payload.programs.find((item: { offering: { raw_program_name: string } }) => (
      item.offering.raw_program_name.toLowerCase().includes(scenario.programQuery)
    ));
    expect(program).toBeDefined();
    expect(program!.deadlines).toHaveLength(scenario.deadlines.length);
    expect(program!.deadlines).toEqual(expect.arrayContaining(scenario.deadlines.map(([type, date]) => (
      expect.objectContaining({ type, date, certainty: 'official' })
    ))));

    await page.goto(scenario.pageUrl);
    const card = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: program!.offering.raw_program_name, exact: true }),
    });
    for (const [type] of scenario.deadlines) {
      await expect(card.getByText(type.replaceAll('_', ' '), { exact: true })).toBeVisible();
    }
    await expect(card.getByRole('link', { name: 'Evidence source', exact: true })).toHaveAttribute('target', '_blank');
    await expect(card.getByRole('link', { name: 'Evidence source', exact: true })).toHaveAttribute('href', scenario.sourcePattern);
  }
});

test('login and registration expose Google, email OTP, phone OTP, and configuration guidance', async ({ page }) => {
  for (const path of ['/login', '/register']) {
    await page.goto(path);

    const googleButton = page.getByRole('button', { name: 'Continue with Google', exact: true });
    await expect(googleButton).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Email code' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Phone code' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send verification code' })).toBeVisible();

    if (!(await googleButton.isEnabled())) {
      await expect(page.getByText('Google and verification sign-in are unavailable until Supabase is configured.')).toBeVisible();
    }
  }
});

test('auth callback rejects missing codes without leaving the local login flow', async ({ request }) => {
  const response = await request.get('/auth/callback?next=%2Fdashboard', { maxRedirects: 0 });

  expect(response.status()).toBe(307);
  expect(response.headers().location).toContain('/login?authError=missing_code');
  expect(response.headers().location).toContain('callbackUrl=%2Fdashboard');
});

test('OTP endpoint validates malformed Pakistani phone numbers before provider access', async ({ request }) => {
  const response = await request.post('/api/auth/otp/send', {
    data: { method: 'phone', phone: '0421234567' },
  });

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({
    error: 'Enter a valid email address or Pakistani mobile number.',
  });
});
