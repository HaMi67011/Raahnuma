import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/assessment/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('assessment submit API', () => {
  it.each([
    { name: 'client-supplied grades', answers: { 'APT-NUM1': 'correct' } },
    { name: 'unknown question IDs', answers: { 'INT-UNKNOWN': '1' } },
    { name: 'out-of-range choices', answers: { 'INT-I1': '6' } },
  ])('rejects $name', async ({ answers }) => {
    const response = await POST(request({ mode: 'explore', answers }));
    expect(response.status).toBe(400);
  });

  it('accepts raw numeric answers and returns a serialized engine result', async () => {
    const response = await POST(request({ mode: 'explore', answers: { 'INT-I1': '5', 'APT-NUM1': '2' } }));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.aiStatus).toBe('skipped');
    expect(data.engineResult.ranked.length).toBeGreaterThan(0);
    expect(data.engineResult.ranked[0].career_id).toBeTruthy();
  });
});
