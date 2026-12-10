import type { VerifyStatement } from '@raahnuma/schema';

const trust = {
  source_url: null,
  source_title: null,
  last_verified: null,
  verified_by: null,
  status: 'UNVERIFIED' as const,
  confidence: null,
  notes: 'Bundled self-reflection prompts. These are guidance questions, not verified admissions facts.',
};

const statements: Array<[number, VerifyStatement['dimension'], string, string, string]> = [
  [1, 'Interest', 'I enjoy solving logic puzzles', 'Enjoys logic puzzles', 'Logic puzzles do not excite you yet'],
  [2, 'Interest', 'I like building things and seeing them work', 'Likes building things', 'Building things is not a big draw yet'],
  [3, 'Work style', 'I can stay focused on one hard problem for hours', 'Can focus for long stretches', 'Long focus is hard right now'],
  [4, 'Skills', 'I am comfortable with maths like algebra and logic', 'Comfortable with maths', 'Maths confidence needs building'],
  [5, 'Mindset', 'I keep trying when my first attempt fails', 'Keeps trying after failures', 'Tends to stop when stuck'],
  [6, 'Mindset', 'I enjoy learning new tools and ideas often', 'Enjoys constant learning', 'Constant learning feels tiring'],
];

const dataStatements: Array<[number, VerifyStatement['dimension'], string, string, string]> = [
  [1, 'Interest', 'I like finding patterns in numbers or data', 'Likes finding patterns in data', 'Data patterns do not interest you yet'],
  [2, 'Mindset', 'I am curious about why something happens, not just what', 'Curious about causes', 'Less drawn to asking why'],
  [3, 'Skills', 'I am comfortable with statistics, or willing to learn it', 'Open to statistics', 'Statistics feels like a big hurdle'],
  [4, 'Work style', 'I have patience for messy, incomplete information', 'Patient with messy data', 'Messy information frustrates you'],
  [5, 'Skills', 'I can explain findings clearly to other people', 'Explains ideas clearly', 'Explaining findings needs practice'],
  [6, 'Work style', 'I enjoy open-ended questions with no single answer', 'Comfortable with open-ended work', 'Prefers questions with one clear answer'],
];

const securityStatements: Array<[number, VerifyStatement['dimension'], string, string, string]> = [
  [1, 'Interest', 'I am curious how systems break or can be tricked', 'Curious how systems break', 'Little curiosity about how systems fail'],
  [2, 'Skills', 'I notice small details that others miss', 'Strong eye for detail', 'Details often slip past you'],
  [3, 'Work style', 'I stay calm when something urgent goes wrong', 'Calm under pressure', 'Urgent problems stress you a lot'],
  [4, 'Interest', 'I am interested in how networks and computers work', 'Interested in how computers work', 'Little interest in networks yet'],
  [5, 'Mindset', 'I take rules and ethics seriously, even when no one checks', 'Strong sense of ethics', 'Rules matter less to you than this work needs'],
  [6, 'Mindset', 'I am happy to keep learning as threats change', 'Happy to keep learning', 'Constant change feels tiring'],
];

const embeddedStatements: Array<[number, VerifyStatement['dimension'], string, string, string]> = [
  [1, 'Interest', 'I enjoy tinkering with electronics or gadgets', 'Enjoys tinkering with electronics', 'Electronics do not draw you in yet'],
  [2, 'Interest', 'I like when code controls something physical', 'Likes code that controls real things', 'Physical devices are not a big draw'],
  [3, 'Skills', 'I am comfortable with physics and maths', 'Comfortable with physics and maths', 'Physics and maths need building'],
  [4, 'Work style', 'I have patience debugging problems I cannot easily see', 'Patient debugging hidden problems', 'Hard-to-see bugs frustrate you'],
  [5, 'Work style', 'I am fine working step by step with precise details', 'Fine with precise step-by-step work', 'Precise detail work is a struggle'],
  [6, 'Mindset', 'I like understanding how things work inside', 'Likes seeing how things work inside', 'Not much drive to look inside things'],
];

function makeStatements(careerId: string, source: Array<[number, VerifyStatement['dimension'], string, string, string]>): VerifyStatement[] {
  return source.map(([n, dimension, text_en, good_text, gap_text]) => ({ career_id: careerId, n, dimension, text_en, text_ur: null, good_text, gap_text, trust }));
}

export const verifyStatements: Record<string, VerifyStatement[]> = {
  software_engineer: makeStatements('software_engineer', statements),
  data_scientist: makeStatements('data_scientist', dataStatements),
  cybersecurity_analyst: makeStatements('cybersecurity_analyst', securityStatements),
  embedded_iot_robotics: makeStatements('embedded_iot_robotics', embeddedStatements),
};
