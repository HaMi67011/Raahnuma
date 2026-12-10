import { describe, expect, it } from 'vitest';
import { normalizePakistanPhone } from './phone';

describe('normalizePakistanPhone', () => {
  it.each([
    '03001234567',
    '+923001234567',
    '923001234567',
    '0300 1234567',
    '+92 (300) 123-4567',
  ])('normalizes %s to E.164', input => {
    expect(normalizePakistanPhone(input)).toBe('+923001234567');
  });

  it.each([
    '',
    '1234567',
    '0300123456',
    '030012345678',
    '+92300123456',
    '+92001234567',
    '+922123456789',
    '0421234567',
    '0300ABC1234',
    '++923001234567',
    '00923001234567',
  ])('rejects malformed or non-mobile input %s', input => {
    expect(normalizePakistanPhone(input)).toBeNull();
  });
});
