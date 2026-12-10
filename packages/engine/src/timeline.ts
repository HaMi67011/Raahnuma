// Timeline builder - works backward from deadlines
import { Deadline, ProgramOffering } from '@raahnuma/schema';

export interface TimelineStage {
  phase: string;
  title: string;
  items: string[];
  startDate: string;
  endDate: string;
}

export function buildTimeline(
  _deadlines: Deadline[],
  _program: ProgramOffering
): TimelineStage[] {
  // Build timeline working backward from official deadlines
  // Placeholder implementation
  return [
    {
      phase: 'Now – Jun',
      title: 'Prepare & Register',
      items: ['Study for entry tests', 'Register for tests', 'Gather documents'],
      startDate: '2025-01-01',
      endDate: '2025-06-30',
    },
    {
      phase: 'Jul – Aug',
      title: 'Test & Apply',
      items: ['Take entry tests', 'Submit applications', 'Track deadlines'],
      startDate: '2025-07-01',
      endDate: '2025-08-31',
    },
    {
      phase: 'Sep – Oct',
      title: 'Results & Decide',
      items: ['Check merit lists', 'Accept offer', 'Pay fees'],
      startDate: '2025-09-01',
      endDate: '2025-10-31',
    },
    {
      phase: 'Nov',
      title: 'Classes Begin',
      items: ['Orientation', 'Course registration', 'Start classes'],
      startDate: '2025-11-01',
      endDate: '2025-11-30',
    },
  ];
}

export function generateICS(
  _deadlines: Deadline[],
  _programName: string
): string {
  // Generate .ics calendar file content
  // Placeholder implementation
  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Raahnuma//Career Guidance//EN
END:VCALENDAR`;
}