export interface Classroom {
  id: string | number;
  name: string;
  student_count?: number;
  description?: string;
  total_classes?: number;
  assignment_weight?: number;
  post_test_weight?: number;
  affective_weight?: number;
  midterm_weight?: number;
  final_weight?: number;
  midterm_max_score?: number;
  final_max_score?: number;
  total_weeks?: number;
  curriculum_type?: 'pvch' | 'pvs' | 'custom' | string;
  semester_start_date?: string | null;
}

export interface Student {
  id: string | number;
  student_code?: string;
  name: string;
  classroom_id?: string | number;
  grade_level?: string | null;
  branch?: string | null;
  midterm_score?: number | null;
  final_score?: number | null;
  affective_score?: number | null;
}

export interface ScoreStructure {
  lesson_number: number;
  lesson_name: string;
  max_assignment_score: number;
  max_post_test_score: number;
  hours: number;
}

export interface ScoreValue {
  assignment_score: number | string;
  post_test_score: number | string;
}

export interface ScoresMap {
  [studentId: string]: ScoreValue;
}

export interface FullMatrixScoresMap {
  [key: string]: {
    assignment_score: number | string;
    post_test_score: number | string;
  };
}

export interface AnalyticsSummary {
  avgScore: number;
  completionRate: number;
  highestScore: number;
  lowestScore: number;
  totalMaxScore: number;
}

export interface WeeklyAttendanceCounts {
  absent: number;
  leave: number;
  present: number;
  late: number;
  noData: number;
  total: number;
}

export function parseSafeDateStr(rawDate: unknown): string {
  if (!rawDate) return '';
  if (typeof rawDate === 'string') {
    const clean = rawDate.split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  }
  try {
    const d = new Date(rawDate as string | number | Date);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0];
  } catch {
    return '';
  }
}

export function formatThaiFullDateHeader(dateStr?: string) {
  if (!dateStr) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const d = isoMatch
    ? new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])))
    : new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  const THAI_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const THAI_SHORT_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const dayName = THAI_DAYS[d.getUTCDay()];
  const dayNum = d.getUTCDate();
  const monthName = THAI_SHORT_MONTHS[d.getUTCMonth()];
  return {
    dayName,
    label: `${dayName} ${dayNum} ${monthName}`,
    shortLabel: `${dayNum} ${monthName}`,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Generates strictly increasing weekly dates (W1..WN) for the Scores matrix.
 * Recorded attendance dates populate earlier weeks sequentially, and subsequent
 * planned weeks advance along the classroom's regular teaching schedule without
 * repeating or stepping backward when actual check-ins shift from `semesterStartDate`.
 */
export function calculateScoreWeekDates({
  semesterStartDate,
  teachingDays,
  totalWeeks,
  actualAttendanceDates = [],
}: {
  semesterStartDate: string;
  teachingDays: number[];
  totalWeeks: number;
  actualAttendanceDates?: string[];
}): Record<number, string> {
  if (!semesterStartDate || totalWeeks <= 0) return {};

  const validTeachingDays = teachingDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  const effectiveTeachingDays = validTeachingDays.length > 0 ? validTeachingDays : [2];

  const parts = semesterStartDate.split('-').map(Number);
  const startUtc =
    parts.length === 3 && parts.every((n) => !Number.isNaN(n))
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date(semesterStartDate);
  if (isNaN(startUtc.getTime())) return {};

  const getSchemaDay = (d: Date) => (d.getUTCDay() + 6) % 7;
  const current = new Date(startUtc);
  let guard = 0;
  while (!effectiveTeachingDays.includes(getSchemaDay(current)) && guard < 7) {
    current.setUTCDate(current.getUTCDate() + 1);
    guard++;
  }

  const firstTeachingMs = current.getTime();
  const uniqueActualDates = Array.from(
    new Set(actualAttendanceDates.map((d) => parseSafeDateStr(d)).filter((d) => d !== ''))
  ).sort();

  const weekMap: Record<number, string> = {};
  let lastAssignedMs: number | null = null;

  for (let w = 1; w <= totalWeeks; w++) {
    const actualDate = uniqueActualDates[w - 1];
    if (actualDate) {
      weekMap[w] = actualDate;
      const actualParts = actualDate.split('-').map(Number);
      if (actualParts.length === 3 && actualParts.every((n) => !Number.isNaN(n))) {
        lastAssignedMs = Date.UTC(actualParts[0], actualParts[1] - 1, actualParts[2]);
      }
      continue;
    }

    let candidateMs = firstTeachingMs + (w - 1) * 7 * DAY_MS;
    // Keep planned weeks strictly later (>= 4 days) than the previous assigned date
    // while staying aligned with the classroom's regular teaching weekday
    while (lastAssignedMs !== null && candidateMs - lastAssignedMs < 4 * DAY_MS) {
      candidateMs += 7 * DAY_MS;
    }

    weekMap[w] = new Date(candidateMs).toISOString().split('T')[0];
    lastAssignedMs = candidateMs;
  }

  return weekMap;
}

