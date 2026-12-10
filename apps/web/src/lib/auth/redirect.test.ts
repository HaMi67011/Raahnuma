import { describe, expect, it } from 'vitest';
import { buildOAuthCallbackUrl, getSafeLocalPath } from './redirect';

describe('getSafeLocalPath', () => {
  it.each(['/', '/dashboard', '/admissions?university=nust', '/roadmap?career=software-engineer#saved']) (
    'preserves local path %s',
    path => {
      expect(getSafeLocalPath(path)).toBe(path);
    }
  );

  it.each([
    undefined,
    null,
    '',
    'dashboard',
    'https://evil.example/path',
    '//evil.example/path',
    '///evil.example/path',
    '/\\evil.example/path',
    '/%2Fevil.example/path',
    '/%5Cevil.example/path',
    '/%0A%0Devil.example',
    '/%E0%A4%A',
  ])('rejects unsafe path %s', path => {
    expect(getSafeLocalPath(path)).toBe('/');
  });
});

describe('buildOAuthCallbackUrl', () => {
  it('builds a local callback with a safely encoded next path', () => {
    expect(buildOAuthCallbackUrl('http://localhost:3000', '/dashboard?tab=saved')).toBe(
      'http://localhost:3000/auth/callback?next=%2Fdashboard%3Ftab%3Dsaved'
    );
  });

  it('does not carry an external redirect through Google OAuth', () => {
    expect(buildOAuthCallbackUrl('https://raahnuma.example', '//evil.example')).toBe(
      'https://raahnuma.example/auth/callback?next=%2F'
    );
  });
});
