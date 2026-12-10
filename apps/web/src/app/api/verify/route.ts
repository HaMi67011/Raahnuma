import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { scoreVerify } from '@raahnuma/engine';
import { seedCareers, verifyStatements } from '@raahnuma/content';

const VerifySchema = z.object({
  careerId: z.string(),
  answers: z.record(z.string(), z.union([z.literal(0), z.literal(33), z.literal(67), z.literal(100)])),
});

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 });
    }

    const { careerId, answers } = parsed.data;
    const statements = verifyStatements[careerId];
    if (!seedCareers.some(career => career.id === careerId) || !statements) {
      return NextResponse.json({ error: 'Career not found' }, { status: 404 });
    }
    const ids = new Set(statements.map(statement => String(statement.n)));
    if (Object.keys(answers).some(id => !ids.has(id))) {
      return NextResponse.json({ error: 'Unknown statement ID' }, { status: 400 });
    }

    const result = scoreVerify(statements, Object.entries(answers).map(([statementId, value]) => ({ statementId: Number(statementId), value })));
    return NextResponse.json(result);
  } catch (error) {
    console.error('Verify scoring error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
