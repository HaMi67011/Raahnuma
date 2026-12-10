import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assessmentQuestions } from '@raahnuma/content';
import { serializeEngineOutput, submitAssessment } from '@/lib/assessment-server';

const SubmitSchema = z.object({
  mode: z.enum(['explore', 'verify']),
  verifyCareerId: z.string().optional(),
  answers: z.record(z.string(), z.string().regex(/^\d+$/)).refine(
    answers => Object.keys(answers).every(id => assessmentQuestions.some(question => question.id === id)),
    'Answers contain unknown question IDs',
  ),
});

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    const parsed = SubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 });
    }

    const input = parsed.data;
    for (const [id, answer] of Object.entries(input.answers)) {
      const question = assessmentQuestions.find(item => item.id === id)!;
      const index = Number(answer) - 1;
      if (index < 0 || index >= question.options.length) {
        return NextResponse.json({ error: `Invalid answer for ${id}` }, { status: 400 });
      }
    }

    const { engineResult, aiStatus } = await submitAssessment(input);
    return NextResponse.json({ sessionId: crypto.randomUUID(), engineResult: serializeEngineOutput(engineResult), aiStatus });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNKNOWN_CAREER') {
      return NextResponse.json({ error: 'Career not found' }, { status: 404 });
    }
    console.error('Assessment submit error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
