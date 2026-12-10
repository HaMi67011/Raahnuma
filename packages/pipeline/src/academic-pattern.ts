export interface OfficialExamPattern {
  academic_system: "semester" | "annual" | "trimester" | "unknown";
  exam_components: string[];
}

const COMPONENT = /\b(mid[- ]?term(?:\s+examination|\s+exam)?|final[- ]?term(?:\s+examination|\s+exam)?|final\s+examination|sessional(?:\s+assessment)?|assignments?|quizzes|presentations?|attendance|class\s+participation|projects?|thesis|viva\s+voce)\b/gi;
const ASSESSMENT_CONTEXT = /\b(?:assessment|assessments|examination|examinations|exams?|marks?|weightage|weight|distribution|grading|evaluation|component|components|pattern)\b/i;

export function extractExamPattern(text: string): OfficialExamPattern {
  const academic_system = /\btrimester(?:\s+(?:system|pattern|examination))?\b/i.test(text)
    ? "trimester"
    : /\b(?:semester\s+(?:system|pattern|based)|semester[- ]based|two\s+semesters?|semester\s+examinations?)\b/i.test(text)
      ? "semester"
      : /\bannual\s+(?:system|pattern|examination|exams?)\b/i.test(text) ? "annual" : "unknown";

  const components: string[] = [];
  const sentences = text.split(/(?<=[.;])\s+|\r?\n+/).map(sentence => sentence.trim()).filter(Boolean);
  for (const sentence of sentences) {
    COMPONENT.lastIndex = 0;
    if (!COMPONENT.test(sentence) || !ASSESSMENT_CONTEXT.test(sentence) || sentence.length > 400) continue;
    components.push(sentence);
  }
  if (components.length === 0) {
    COMPONENT.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = COMPONENT.exec(text)) !== null) {
      const start = Math.max(0, match.index - 140);
      const end = Math.min(text.length, match.index + match[0].length + 180);
      const excerpt = text.slice(start, end).replace(/\s+/g, " ").trim();
      if (ASSESSMENT_CONTEXT.test(excerpt)) components.push(excerpt);
    }
  }
  return { academic_system, exam_components: [...new Set(components)].slice(0, 8) };
}
