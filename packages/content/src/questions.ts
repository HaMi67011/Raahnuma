export interface AssessmentQuestion {
  id: string;
  prompt: string;
  options: string[];
}

const interests: Array<[string, string]> = [
  ['INT-R1', 'Fixing or assembling a machine or gadget'],
  ['INT-R2', 'Building or repairing something with tools'],
  ['INT-R3', 'Working with electronics, wires or sensors'],
  ['INT-I1', 'Figuring out why something does not work'],
  ['INT-I2', 'Reading about how science or technology works'],
  ['INT-I3', 'Looking at data to find a pattern'],
  ['INT-A1', 'Designing a poster, app screen or graphic'],
  ['INT-A2', 'Making videos, writing, or other original content'],
  ['INT-A3', 'Coming up with a completely new idea'],
  ['INT-S1', 'Explaining something to a classmate until they understand'],
  ['INT-S2', 'Listening to someone’s problem and helping them'],
  ['INT-S3', 'Taking part in community or volunteer work'],
  ['INT-E1', 'Leading a group project'],
  ['INT-E2', 'Convincing people to try your idea or product'],
  ['INT-E3', 'Starting a small business'],
  ['INT-C1', 'Organizing records or schedules so everything is tidy'],
  ['INT-C2', 'Following exact procedures to get an accurate result'],
  ['INT-C3', 'Working with numbers in a spreadsheet or accounts'],
];

const aptitude: Array<[string, string, string[]]> = [
  ['APT-NUM1', 'What comes next? 3, 6, 11, 18, 27, ?', ['36', '38', '40', '45']],
  ['APT-NUM2', 'A shop raises a price by 25%, then gives a 20% discount on the new price. Compared with the original price, the final price is:', ['5% higher', 'the same', '5% lower', '10% higher']],
  ['APT-NUM3', '6 workers finish a job in 10 days. At the same rate, how many days would 15 workers need?', ['3', '4', '5', '6']],
  ['APT-NUM4', 'Ali and Sara share Rs 7,200 in the ratio 5 : 3. How much does Sara get?', ['Rs 2,400', 'Rs 2,700', 'Rs 3,000', 'Rs 3,600']],
  ['APT-LOG1', 'AZ, BY, CX, ?', ['DW', 'DV', 'EW', 'CW']],
  ['APT-LOG2', 'All engineers are problem solvers. Some problem solvers are artists. Which statement MUST be true?', ['Some engineers are artists', 'All artists are engineers', 'Some artists are problem solvers', 'No engineer is an artist']],
  ['APT-LOG3', 'Which number does not belong? 2, 3, 5, 9, 11', ['2', '5', '9', '11']],
  ['APT-LOG4', 'If 3 machines make 3 widgets in 3 minutes, how long do 100 machines take to make 100 widgets?', ['1 minute', '3 minutes', '33 minutes', '100 minutes']],
  ['APT-VER1', 'Read: “A bridge’s strength depends not only on its materials but on how forces are spread across its structure. Engineers therefore test designs with models before construction.” What is the main point?', ['Bridges are built from strong materials only', 'Engineers test designs because strength depends on structure as well as materials', 'Models are cheaper than real bridges', 'Construction should be done quickly']],
  ['APT-VER2', 'Which word is closest in meaning to “meticulous”?', ['careless', 'quick', 'very careful', 'loud']],
  ['APT-SPA1', 'A cube is painted red on all faces, then cut into 27 equal small cubes (3 × 3 × 3). How many small cubes have exactly one face painted?', ['4', '6', '8', '12']],
  ['APT-SPA2', 'A square paper is folded in half twice (making a smaller square). One hole is punched through the center of the folded square. When fully unfolded, how many holes does the paper have?', ['1', '2', '4', '8']],
];

const traits: Array<[string, string]> = [
  ['WS-FOCUS', 'I can stay focused on one hard problem for a long time'],
  ['WS-PERSISTENCE', 'When my first attempt fails, I try again instead of giving up'],
  ['WS-STRUCTURE', 'I prefer clear steps and instructions over open-ended tasks'],
  ['WS-AMBIGUITY', 'I am comfortable when a problem has no clear answer yet'],
  ['WS-COLLABORATION', 'I get energy from working in a team'],
  ['WS-COMMUNICATION', 'I can explain my ideas clearly to other people'],
  ['WS-PRESSURE', 'I stay calm when time is short or something goes wrong'],
  ['WS-HANDSON', 'I prefer working with real objects over only screens and papers'],
];

const values: Array<[string, string, string]> = [
  ['VAL-01', 'Higher pay, even with more pressure', 'Moderate pay with less pressure'],
  ['VAL-02', 'A secure job that rarely changes', 'A fast-changing field with new things to learn'],
  ['VAL-03', 'Creating something new', 'Following proven methods precisely'],
  ['VAL-04', 'Work that directly helps people', 'Solving hard technical problems'],
  ['VAL-05', 'Flexible hours or remote work', 'A stable place and routine'],
  ['VAL-06', 'A chance to work or study abroad', 'Staying close to family and my home city'],
];

const tryouts: Array<[string, string, string]> = [
  ['TRY-software1', 'What does this program print?', 'total = 0\nfor n in [1, 2, 3]:\n    total = total + n * 2\nprint(total)'],
  ['TRY-software2', 'This program should print the largest number but prints the wrong answer. Which line has the bug?', '1  nums = [4, 9, 2, 7]\n2  best = 0\n3  for n in nums:\n4      if n < best:\n5          best = n\n6  print(best)'],
  ['TRY-data1', 'Monthly sales: Jan 120, Feb 150, Mar 140, Apr 200. Which month had the largest increase over the month before?', ''],
  ['TRY-hardware1', 'A battery is connected to two bulbs in series (one path). One bulb burns out and breaks the circuit. What happens to the other bulb?', ''],
];

const tryoutOptions: Record<string, string[]> = {
  'TRY-software1': ['6', '12', '14', '18'],
  'TRY-software2': ['line 2', 'line 4', 'line 5', 'line 6'],
  'TRY-data1': ['Jan', 'Feb', 'Mar', 'Apr'],
  'TRY-hardware1': ['it gets brighter', 'it stays the same', 'it goes off', 'it flickers'],
};

export const assessmentQuestions: AssessmentQuestion[] = [
  ...interests.map(([id, statement]) => ({
    id,
    prompt: `How much would you enjoy: ${statement}?`,
    options: ['Not at all', 'A little', 'Neutral', 'Quite a lot', 'Very much'],
  })),
  ...aptitude.map(([id, prompt, options]) => ({ id, prompt, options })),
  ...traits.map(([id, prompt]) => ({
    id,
    prompt,
    options: ['Not me', 'A little', 'Mostly', 'Very me'],
  })),
  ...values.map(([id, first, second]) => ({
    id,
    prompt: 'If you had to choose, which matters more to you?',
    options: [first, second],
  })),
  ...tryouts.map(([id, prompt, code]) => ({
    id,
    prompt: code ? `${prompt}\n${code}` : prompt,
    options: tryoutOptions[id],
  })),
];

export const assessmentQuestionMap = new Map(assessmentQuestions.map(question => [question.id, question]));
