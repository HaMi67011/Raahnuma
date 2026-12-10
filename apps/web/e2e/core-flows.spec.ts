import { expect, test } from '@playwright/test';

test('home page exposes the working navigation and health endpoint', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Find careers that fit you.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start Free Assessment' })).toHaveAttribute('href', '/assessment');
  await expect(page.getByRole('link', { name: 'Compare Degrees Side by Side' }).first()).toHaveAttribute('href', '/compare');

  const response = await request.get('/api/health');
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ status: 'ok', service: 'raahnuma-web' });
});

test('completes the 48-question assessment and persists roadmap choices', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/assessment');

  for (let index = 0; index < 48; index++) {
    await expect(page.getByText(`Question ${index + 1} of 48`, { exact: true })).toBeVisible();
    await page.getByRole('radiogroup').getByRole('radio').first().click();
    await page.getByRole('button', { name: index === 47 ? 'Finish' : 'Next', exact: true }).click();
  }

  await expect(page).toHaveURL(/\/results$/);
  await expect(page.getByText('Rank #1')).toBeVisible();
  await page.getByRole('link', { name: 'Plan My Path' }).first().click();
  await expect(page).toHaveURL(/\/roadmap\?career=/);
  await expect(page.getByRole('heading', { name: 'Your Personal Roadmap' })).toBeVisible();

  const shortlist = page.getByRole('checkbox', { name: 'Shortlist NUST' });
  await shortlist.locator('..').click();
  await expect(shortlist).toBeChecked();
  await page.getByRole('checkbox', { name: 'Choose target career(s)' }).check();
  await page.reload();
  await expect(shortlist).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Choose target career(s)' })).toBeChecked();
});

test('calculates a live verify fit card', async ({ page }) => {
  await page.goto('/verify');
  const options = page.getByRole('radio', { name: 'Very me' });
  for (let index = 0; index < 6; index++) {
    await options.nth(index).click();
  }
  await expect(page.getByText('6 of 6 answered')).toBeVisible();
  await expect(page.getByText('Strong Fit', { exact: true })).toBeVisible();
  await expect(page.getByText('100%', { exact: true }).first()).toBeVisible();
});

test('lets users compare any two or three HEC degree disciplines', async ({ page, request }) => {
  const catalogResponse = await request.get('/api/degrees');
  expect(catalogResponse.ok()).toBe(true);
  const catalog = await catalogResponse.json();

  await page.goto('/compare');
  const first = page.getByLabel('Degree 1', { exact: true });
  const second = page.getByLabel('Degree 2', { exact: true });
  const third = page.getByLabel('Degree 3 (optional)', { exact: true });

  await expect(first.locator('option')).toHaveCount(catalog.summary.catalogTotal);
  await expect(second.locator('option')).toHaveCount(catalog.summary.catalogTotal);
  await expect(third.locator('option')).toHaveCount(catalog.summary.catalogTotal + 1);

  await third.selectOption('');
  await second.selectOption({ label: 'Nursing' });
  await first.selectOption({ label: 'Fine Arts' });
  await third.selectOption({ label: 'Physics' });

  await expect(page.getByText('Selected: Fine Arts, Nursing, Physics', { exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /^Fine Arts/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /^Nursing/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /^Physics/ })).toBeVisible();
  await expect(page.getByRole('columnheader')).toHaveCount(4);
  await expect(page.getByRole('row', { name: /Degree levels stated by HEC/ })).toContainText('BFA, MFA');
  await expect(page.getByRole('row', { name: /Degree levels stated by HEC/ })).toContainText('BSN, MSN');

  await third.selectOption('');
  await expect(page.getByText('Selected: Fine Arts, Nursing', { exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader')).toHaveCount(3);
  await expect(page.getByRole('columnheader', { name: /^Physics/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Official HEC curriculum', exact: true })).toHaveCount(2);
});

test('prevents duplicate degree selections and supports swapping and resetting slots', async ({ page }) => {
  await page.goto('/compare');
  const first = page.getByLabel('Degree 1', { exact: true });
  const second = page.getByLabel('Degree 2', { exact: true });
  const third = page.getByLabel('Degree 3 (optional)', { exact: true });

  await expect(second.locator('option[value="curr_computer_science"]')).toBeDisabled();
  await expect(third.locator('option[value="curr_fine_arts"]')).toBeDisabled();

  await first.selectOption({ label: 'Physics' });
  await expect(second.locator('option[value="curr_physics"]')).toBeDisabled();
  await page.getByRole('button', { name: 'Swap first two', exact: true }).click();

  await expect(first).toHaveValue('curr_fine_arts');
  await expect(second).toHaveValue('curr_physics');
  await expect(third).toHaveValue('curr_nursing');
  const headers = await page.getByRole('columnheader').allTextContents();
  expect(headers[1]).toContain('Fine Arts');
  expect(headers[2]).toContain('Physics');

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(first).toHaveValue('curr_computer_science');
  await expect(second).toHaveValue('curr_fine_arts');
  await expect(third).toHaveValue('curr_nursing');
});

test('saves a device-local error report', async ({ page }) => {
  await page.goto('/report-error');
  await page.getByLabel('Content type').fill('entry test');
  await page.getByLabel('Page or record identifier').fill('NUST NET');
  await page.getByLabel('What needs correcting?').fill('Please verify the current registration window.');
  await page.getByRole('button', { name: 'Save Report Locally' }).click();
  await expect(page.getByRole('status')).toContainText('Report saved on this device');
});
