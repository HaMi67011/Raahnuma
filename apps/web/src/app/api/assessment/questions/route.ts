import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { assessmentQuestions, type AssessmentQuestion } from '@raahnuma/content';

export const dynamic = 'force-dynamic';

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

const GeneratedItemSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(10).max(320),
  options: z.array(z.string().min(1).max(160)).min(2).max(5),
});

const GeneratedPayloadSchema = z.object({
  questions: z.array(GeneratedItemSchema).min(1),
});

const SCENARIO_THEMES = [
  'university projects, Pakistani startups, hospitals, engineering labs, and finance firms',
  'everyday campus life, freelancing, software teams, architecture studios, and research labs',
  'modern industries in Pakistan: AI/robotics, healthcare, fintech, civil infrastructure, and digital media',
  'real-world problem solving across clinics, factories, tech companies, banks, and creative agencies',
];

function buildQuestionGenerationPrompt(
  baseQuestions: AssessmentQuestion[],
  sessionSeed: string,
  theme: string
): { system: string; user: string } {
  // Only rephrase subjective/preference sections (INT-*, WS-*, VAL-*); keep objective APT-* & TRY-* answer-keyed items exact
  // so deterministic scoring accuracy is 100% preserved.
  const rewritable = baseQuestions.filter(q =>
    q.id.startsWith('INT-') || q.id.startsWith('WS-') || q.id.startsWith('VAL-')
  );

  const system = [
    'You are an expert career-guidance psychometric writer for students in Pakistan (FSc, ICS, A-Levels, and undergraduates).',
    'Your task is to generate a fresh, unique, engaging, and crystal-clear version of each career-assessment question.',
    'STRICT RULES:',
    '1. Return ONLY valid JSON matching: { "questions": [ { "id": string, "prompt": string, "options": string[] } ] }.',
    '2. Keep EVERY exact "id" unchanged from the input list.',
    '3. Keep the EXACT same number of options and the same psychological construct/polarity for each question:',
    '   - For INT-* and WS-* questions (5-point Likert scale): keep the exact 5 options unchanged.',
    '   - For VAL-* questions (2-option trade-off): reword both options clearly while preserving the exact trade-off direction (Option 1 vs Option 2).',
    '4. Make every prompt unique, natural, concrete, and relatable to Pakistani students using the provided session theme and seed — avoid robotic repetition.',
    '5. Keep prompts concise (1–2 sentences, plain English, no markdown, no numbering prefixes).',
  ].join('\n');

  const user = JSON.stringify({
    session_seed: sessionSeed,
    theme,
    instructions: 'Rewrite the prompt (and VAL-* options) for each item below so this session feels completely fresh and unique while preserving its exact id and construct.',
    items: rewritable.map(q => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options,
    })),
  });

  return { system, user };
}

export async function GET(request: Request) {
  const apiKey = process.env.GROQ_API_KEY;
  const { searchParams } = new URL(request.url);
  const seed = searchParams.get('seed') || randomUUID();
  const theme = SCENARIO_THEMES[Math.floor(Math.random() * SCENARIO_THEMES.length)];

  if (!apiKey || apiKey === 'your_groq_api_key') {
    return NextResponse.json({
      source: 'static_fallback',
      reason: 'GROQ_API_KEY not configured',
      seed,
      questions: assessmentQuestions,
    });
  }

  const { system, user } = buildQuestionGenerationPrompt(assessmentQuestions, seed, theme);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.85,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      return NextResponse.json({
        source: 'static_fallback',
        reason: `Groq API returned HTTP ${response.status}`,
        seed,
        questions: assessmentQuestions,
      });
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return NextResponse.json({
        source: 'static_fallback',
        reason: 'Empty Groq response',
        seed,
        questions: assessmentQuestions,
      });
    }

    const parsed = GeneratedPayloadSchema.safeParse(JSON.parse(content));
    if (!parsed.success) {
      return NextResponse.json({
        source: 'static_fallback',
        reason: 'Groq output failed schema validation',
        seed,
        questions: assessmentQuestions,
      });
    }

    const byId = new Map(parsed.data.questions.map(q => [q.id, q]));
    const merged: AssessmentQuestion[] = assessmentQuestions.map(base => {
      const gen = byId.get(base.id);
      if (!gen) return base;
      // Enforce exact option count and keep Likert options consistent
      const isLikert = base.id.startsWith('INT-') || base.id.startsWith('WS-');
      const options = isLikert
        ? base.options
        : gen.options.length === base.options.length
          ? gen.options
          : base.options;
      return {
        id: base.id,
        prompt: gen.prompt.trim(),
        options,
      };
    });

    return NextResponse.json({
      source: 'groq',
      model: GROQ_MODEL,
      seed,
      questions: merged,
    });
  } catch {
    clearTimeout(timeout);
    return NextResponse.json({
      source: 'static_fallback',
      reason: 'Groq request failed or timed out',
      seed,
      questions: assessmentQuestions,
    });
  }
}
