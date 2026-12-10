export const DEGREE_FIELDS = [
  {
    id: 'computing',
    name: 'Computing & AI',
    description: 'Computer science, software, data, AI, cybersecurity, and information technology.',
  },
  {
    id: 'engineering',
    name: 'Engineering & Technology',
    description: 'Electrical, mechanical, civil, chemical, computer, and other engineering disciplines.',
  },
  {
    id: 'medical_health',
    name: 'Medical & Health Sciences',
    description: 'Medicine, dentistry, nursing, pharmacy, allied health, and traditional medical sciences.',
  },
  {
    id: 'natural_sciences',
    name: 'Natural Sciences',
    description: 'Physics, chemistry, biology, mathematics, environmental science, and related fields.',
  },
  {
    id: 'arts_humanities',
    name: 'Arts & Humanities',
    description: 'Languages, literature, history, philosophy, religion, music, and fine arts.',
  },
  {
    id: 'social_sciences',
    name: 'Social Sciences',
    description: 'Psychology, sociology, political science, anthropology, and public policy.',
  },
  {
    id: 'business',
    name: 'Business & Economics',
    description: 'Business administration, commerce, accounting, finance, management, and economics.',
  },
  {
    id: 'agriculture',
    name: 'Agriculture & Life Sciences',
    description: 'Agriculture, agronomy, agricultural economics, food science, and animal sciences.',
  },
  {
    id: 'law',
    name: 'Law & Shariah',
    description: 'Law, jurisprudence, Shariah, and related legal studies.',
  },
  {
    id: 'education',
    name: 'Education & Training',
    description: 'Teacher education, counselling, educational leadership, and training.',
  },
  {
    id: 'media_communications',
    name: 'Media & Communication',
    description: 'Journalism, mass communication, advertising, broadcasting, and digital media.',
  },
  {
    id: 'architecture_design',
    name: 'Architecture & Design',
    description: 'Architecture, planning, fashion, textile, graphics, and other design disciplines.',
  },
  {
    id: 'other',
    name: 'Other HEC Disciplines',
    description: 'Official HEC curriculum disciplines outside the major browsing groups.',
  },
] as const;

export type DegreeFieldId = typeof DEGREE_FIELDS[number]['id'];

export function getDegreeField(id: string) {
  return DEGREE_FIELDS.find(field => field.id === id);
}

function includesAny(search: string, keywords: readonly string[]): boolean {
  return keywords.some(keyword => search.includes(keyword));
}

/**
 * Field groups are a navigation aid, not an HEC classification. The official
 * discipline name and source remain unchanged in the generated catalog.
 */
export function classifyDegreeField(name: string): DegreeFieldId {
  const normalized = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const search = ` ${normalized} `;

  if (includesAny(search, [
    ' engineering ', ' engineer ', ' avionic ', ' metallurgy ', ' metallurgical ',
    ' mechatronic ', ' electronics ', ' engg ', ' telecommunication ', ' b tech ', ' btech ',
  ])) return 'engineering';

  if (includesAny(search, [
    ' computer ', ' computing ', ' software ', ' cyber ', ' data science ',
    ' artificial intelligence ', ' information technology ', ' information security ',
    ' machine learning ', ' network security ', ' internet of things ', ' iot ',
    ' robotics ', ' intelligent systems ',
  ])) return 'computing';

  if (normalized === 'physiology') return 'medical_health';

  if (includesAny(search, [
    ' medicine ', ' medical ', ' surgery ', ' dental ', ' dentistry ', ' pharmacy ',
    ' pharmaceutical ', ' nursing ', ' allied health ', ' physiotherapy ', ' physician ',
    ' radiography ', ' radiology ', ' laboratory ', ' nutrition ', ' dietetic ',
    ' public health ', ' epidemiology ', ' veterinary ', ' homeopath ', ' unani ',
    ' tibb ', ' ayurved ', ' bhms ', ' bums ', ' bds ', ' mbbs ', ' pharm d ',
    ' eastern medicine ', ' health sciences ', ' physical therapy ', ' midwifery ', ' dvm ',
  ])) return 'medical_health';

  if (includesAny(search, [
    ' agriculture ', ' agricultural ', ' agronomy ', ' horticulture ', ' plant protection ',
    ' soil science ', ' soil sciences ', ' food science ', ' food technology ', ' animal husbandry ',
    ' dairy ', ' fisheries ', ' forestry ', ' wildlife ', ' crop ', ' plant physiology ',
    ' plant pathology ', ' entomology ', ' meat science ',
  ])) return 'agriculture';

  if (includesAny(search, [
    ' architecture ', ' town planning ', ' city planning ', ' urban planning ', ' regional planning ',
    ' landscape architecture ', ' interior design ', ' fashion design ', ' textile design ',
    ' graphic design ', ' industrial design ', ' design ', ' m arch ',
  ])) return 'architecture_design';

  if (includesAny(search, [
    ' law ', ' laws ', ' legal ', ' jurisprudence ', ' shariah ', ' llb ', ' l l b ', ' criminology ',
  ])) return 'law';

  if (includesAny(search, [
    ' media ', ' mass communication ', ' journalism ', ' advertising ', ' public relations ',
    ' broadcast ', ' film ', ' television ', ' digital media ',
  ])) return 'media_communications';

  if (includesAny(search, [
    ' education ', ' teacher ', ' training ', ' counselling ', ' counseling ', ' guidance ',
  ])) return 'education';

  if (includesAny(search, [
    ' business ', ' commerce ', ' accounting ', ' finance ', ' management ', ' marketing ',
    ' economics ', ' actuarial ', ' insurance ', ' banking ', ' entrepreneur ', ' tourism ', ' hospitality ',
    ' chartered accountancy ', ' acca ', ' icap ', ' fintech ', ' financial technology ',
  ])) return 'business';

  if (includesAny(search, [
    ' sociology ', ' psychology ', ' political ', ' international relations ', ' international relation ',
    ' anthropology ', ' public administration ', ' development studies ', ' gender studies ', ' peace studies ',
    ' peace and conflict studies ', ' conflict studies ', ' population ', ' social work ', ' geography ',
    ' library ', ' social science ', ' pakistan studies ', ' women studies ', ' women development ',
  ])) return 'social_sciences';

  if (includesAny(search, [
    ' physics ', ' chemistry ', ' biology ', ' mathematics ', ' math ', ' statistics ', ' biochemistry ',
    ' biotechnology ', ' bioinformatics ', ' microbiology ', ' zoology ', ' botany ',
    ' genetics ', ' molecular ', ' environmental science ', ' geology ', ' astronomy ',
    ' astrophysics ', ' marine science ', ' marine sciences ', ' oceanography ', ' space science ',
    ' space sciences ', ' remote sensing ', ' gis ',
  ])) return 'natural_sciences';

  if (includesAny(search, [
    ' arabic ', ' urdu ', ' english ', ' persian ', ' french ', ' german ', ' chinese ', ' punjabi ',
    ' language ', ' linguistics ', ' literature ', ' history ', ' archaeology ', ' philosophy ',
    ' religion ', ' islamic studies ', ' quranic ', ' seerah studies ', ' fine arts ', ' music ', ' theatre ',
    ' drama ', ' visual arts ', ' arts ',
  ])) return 'arts_humanities';

  return 'other';
}
