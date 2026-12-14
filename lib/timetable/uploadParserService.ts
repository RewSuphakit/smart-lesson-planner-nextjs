import prisma from '@/lib/prisma';
import { EntryType } from '@prisma/client';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PERIOD_TIMES, parseTimeToUtc } from '@/lib/constants';
import { getActiveSemesterId } from '@/lib/semester';
import { invalidateCache, userCacheKey } from '@/lib/cache';

export const DAY_MAP: Record<string, number> = {
  'จันทร์': 0, 'วันจันทร์': 0, 'mon': 0, 'monday': 0,
  'อังคาร': 1, 'วันอังคาร': 1, 'tue': 1, 'tuesday': 1,
  'พุธ': 2, 'วันพุธ': 2, 'wed': 2, 'wednesday': 2,
  'พฤหัสบดี': 3, 'วันพฤหัสบดี': 3, 'พฤหัส': 3, 'thu': 3, 'thursday': 3,
  'ศุกร์': 4, 'วันศุกร์': 4, 'fri': 4, 'friday': 4,
  'เสาร์': 5, 'วันเสาร์': 5, 'sat': 5, 'saturday': 5,
  'อาทิตย์': 6, 'วันอาทิตย์': 6, 'sun': 6, 'sunday': 6,
};

export const TYPE_MAP: Record<string, EntryType> = {
  'lecture': 'lecture', 'ทฤษฎี': 'lecture', 'บรรยาย': 'lecture',
  'lab': 'lab', 'ปฏิบัติ': 'lab',
  'activity': 'activity', 'กิจกรรม': 'activity',
  'homeroom': 'homeroom', 'โฮมรูม': 'homeroom', 'เข้าแถว': 'homeroom',
};

export const HEADER_ALIASES: Record<string, string[]> = {
  day: ['วัน', 'day', 'day_of_week', 'วัน/คาบ'],
  start_period: ['คาบเริ่ม', 'start_period', 'คาบเริ่มต้น', 'period_start', 'คาบ'],
  end_period: ['คาบสิ้นสุด', 'end_period', 'คาบจบ', 'period_end'],
  subject_code: ['รหัสวิชา', 'subject_code', 'code', 'รหัส'],
  subject_name: ['ชื่อวิชา', 'subject_name', 'subject', 'วิชา', 'ชื่อ'],
  room: ['ห้อง', 'room', 'ห้องเรียน'],
  group_name: ['กลุ่ม', 'group', 'group_name', 'กลุ่มเรียน', 'sec'],
  entry_type: ['ประเภท', 'type', 'entry_type'],
  instructor: ['อาจารย์', 'instructor', 'ผู้สอน', 'teacher'],
  hours: ['ชั่วโมง', 'hours', 'ชม.', 'ชม'],
};

interface RawAIEntry {
  day_of_week?: number | string;
  start_period?: number | string;
  end_period?: number | string;
  subject_code?: string | null;
  subject_name?: string | null;
  room?: string | null;
  instructor?: string | null;
  group_name?: string | null;
  entry_type?: string | null;
}

export interface TimetableEntryInput {
  userId: number;
  dayOfWeek: number;
  startPeriod: number;
  endPeriod: number;
  startTime: Date | null;
  endTime: Date | null;
  subjectCode: string | null;
  subjectName: string | null;
  room: string | null;
  instructor: string | null;
  groupName: string | null;
  hours: number;
  entryType: EntryType;
  timetableName?: string;
  semester?: string | null;
  semesterId?: number | null;
}

export interface TimeSlotComparable {
  dayOfWeek: number;
  startPeriod: number;
  endPeriod: number;
  subjectCode?: string | null;
  subjectName?: string | null;
}

export interface TimeSlotConflict {
  source: 'intra_file' | 'existing_timetable';
  dayOfWeek: number;
  incomingStartPeriod: number;
  incomingEndPeriod: number;
  incomingSubject: string | null;
  conflictingStartPeriod: number;
  conflictingEndPeriod: number;
  conflictingSubject: string | null;
}

export class TimetableUploadError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'TimetableUploadError';
    this.status = status;
  }
}

/**
 * Maps raw column headers (Thai or English aliases) to normalized field indices.
 */
export function mapTimetableColumns(headers: string[]): Record<string, number> {
  const normalized = headers.map((h) => String(h ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase());
  const headerMap: Record<string, number> = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = normalized.findIndex((h) => aliases.includes(h));
    if (idx >= 0) headerMap[key] = idx;
  }
  return headerMap;
}

/**
 * Parses tabular rows (first row = header) into normalized TimetableEntryInput records.
 */
export function parseTimetableRows(rows: unknown[][], userId: number): TimetableEntryInput[] {
  const nonEmptyRows = rows.filter(
    (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmptyRows.length < 2) {
    throw new TimetableUploadError('ไฟล์ตารางสอนต้องมีอย่างน้อย 2 บรรทัด (header + data)', 400);
  }

  const headers = nonEmptyRows[0].map((h) => String(h ?? ''));
  const headerMap = mapTimetableColumns(headers);

  if (headerMap.day === undefined) {
    throw new TimetableUploadError('ไม่พบคอลัมน์ "วัน" ในไฟล์ตารางสอน — กรุณาตรวจสอบ header', 400);
  }

  const entries: TimetableEntryInput[] = [];
  for (let i = 1; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i].map((c) => String(c ?? '').trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 2) continue;

    const dayStr = (cols[headerMap.day] || '').trim().toLowerCase();
    const dayNum = DAY_MAP[dayStr];
    if (dayNum === undefined) continue;

    const parsedStart = parseInt(cols[headerMap.start_period] ?? '1', 10);
    const startPeriod = Number.isNaN(parsedStart) ? 1 : Math.max(0, Math.min(12, parsedStart));
    const parsedEnd = headerMap.end_period !== undefined ? parseInt(cols[headerMap.end_period], 10) : NaN;
    const endPeriod = Number.isNaN(parsedEnd) ? startPeriod : Math.max(startPeriod, Math.min(12, parsedEnd));
    const hours = startPeriod === 0 ? 0 : (endPeriod - startPeriod + 1);

    const typeStr = (headerMap.entry_type !== undefined ? cols[headerMap.entry_type] : '') || '';
    const entryType: EntryType = TYPE_MAP[typeStr.toLowerCase()] || 'lecture';

    entries.push({
      userId,
      dayOfWeek: dayNum,
      startPeriod,
      endPeriod,
      startTime: parseTimeToUtc(PERIOD_TIMES[startPeriod]?.start),
      endTime: parseTimeToUtc(PERIOD_TIMES[endPeriod]?.end),
      subjectCode: headerMap.subject_code !== undefined ? cols[headerMap.subject_code] || null : null,
      subjectName: headerMap.subject_name !== undefined ? cols[headerMap.subject_name] || null : null,
      room: headerMap.room !== undefined ? cols[headerMap.room] || null : null,
      instructor: headerMap.instructor !== undefined ? cols[headerMap.instructor] || null : null,
      groupName: headerMap.group_name !== undefined ? cols[headerMap.group_name] || null : null,
      hours,
      entryType,
    });
  }

  return entries;
}

/**
 * Parses CSV/TSV text into TimetableEntryInput records.
 */
export function parseCSVTimetable(content: string, userId: number): TimetableEntryInput[] {
  const cleanContent = content.startsWith('\uFEFF') ? content.slice(1) : content;
  const lines = cleanContent.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) {
    throw new TimetableUploadError('ไฟล์ CSV ต้องมีอย่างน้อย 2 บรรทัด (header + data)', 400);
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : ',';
  const rows = lines.map((line) => line.split(delimiter));
  return parseTimetableRows(rows, userId);
}

/**
 * Parses an Excel (.xlsx / .xls) buffer into TimetableEntryInput records.
 */
export async function parseExcelTimetable(buffer: Buffer, userId: number): Promise<TimetableEntryInput[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new TimetableUploadError('ไม่พบชีตข้อมูลในไฟล์ Excel', 400);
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return parseTimetableRows(rows, userId);
}

function normalizeAIEntryType(raw?: string | null): EntryType {
  const rawType = (raw || 'lecture').toLowerCase().trim();
  if (rawType === 'lab' || rawType.includes('lab') || rawType.includes('ปฏิบัติ')) {
    return 'lab';
  }
  if (rawType === 'activity' || rawType.includes('activity') || rawType.includes('กิจกรรม') || rawType.includes('ลูกเสือ')) {
    return 'activity';
  }
  if (rawType === 'homeroom' || rawType.includes('homeroom') || rawType.includes('โฮมรูม') || rawType.includes('เข้าแถว') || rawType.includes('เสาธง')) {
    return 'homeroom';
  }
  return 'lecture';
}

function mapRawAIEntries(items: RawAIEntry[], userId: number): TimetableEntryInput[] {
  return items.map((item) => {
    const parsedStart =
      item.start_period !== undefined && item.start_period !== null
        ? parseInt(String(item.start_period), 10)
        : NaN;
    const startP = Number.isNaN(parsedStart) ? 1 : Math.max(0, Math.min(12, parsedStart));
    const parsedEnd =
      item.end_period !== undefined && item.end_period !== null
        ? parseInt(String(item.end_period), 10)
        : NaN;
    const endP = Number.isNaN(parsedEnd) ? startP : Math.max(startP, Math.min(12, parsedEnd));

    return {
      userId,
      dayOfWeek: Math.max(0, Math.min(6, Number(item.day_of_week) || 0)),
      startPeriod: startP,
      endPeriod: endP,
      startTime: parseTimeToUtc(PERIOD_TIMES[startP]?.start),
      endTime: parseTimeToUtc(PERIOD_TIMES[endP]?.end),
      subjectCode: item.subject_code || null,
      subjectName: item.subject_name || null,
      room: item.room || null,
      instructor: item.instructor || null,
      groupName: item.group_name || null,
      hours: startP === 0 ? 0 : endP - startP + 1,
      entryType: normalizeAIEntryType(item.entry_type),
    };
  });
}

async function callGeminiWithFallback(
  genAI: GoogleGenerativeAI,
  parts: (string | { inlineData: { data: string; mimeType: string } })[]
) {
  const customModel = process.env.GEMINI_MODEL;
  const models = [
    ...(customModel ? [customModel] : []),
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
  ];
  let lastError: Error | null = null;

  for (const modelName of models) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
        },
      });
      return await model.generateContent(parts);
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.warn(`Gemini model ${modelName} attempt failed: ${lastError.message}`);
    }
  }

  throw new Error(`Google Gemini API ไม่สามารถประมวลผลได้ในขณะนี้: ${lastError?.message || 'Unknown'}`);
}

export function parsePDFRegexFallback(text: string, userId: number): TimetableEntryInput[] {
  const lines = text.split(/\r?\n/).filter((l: string) => l.trim());
  const entries: TimetableEntryInput[] = [];
  const dayPatterns = Object.keys(DAY_MAP);

  let currentDay: number | null = null;
  for (const line of lines) {
    const trimmed = line.trim();
    for (const pattern of dayPatterns) {
      if (trimmed.startsWith(pattern) || trimmed.toLowerCase().startsWith(pattern)) {
        currentDay = DAY_MAP[pattern.toLowerCase()];
        break;
      }
    }

    const codeMatch = trimmed.match(/(\d{5}-\d{4})/g);
    if (codeMatch && currentDay !== null) {
      for (const code of codeMatch) {
        const afterCode = trimmed.split(code)[1] || '';
        const parts = afterCode.trim().split(/\s{2,}/);
        entries.push({
          userId,
          dayOfWeek: currentDay,
          startPeriod: 1,
          endPeriod: 1,
          startTime: parseTimeToUtc(PERIOD_TIMES[1].start),
          endTime: parseTimeToUtc(PERIOD_TIMES[1].end),
          subjectCode: code,
          subjectName: parts[0]?.trim() || null,
          room: parts[1]?.trim() || null,
          instructor: null,
          groupName: parts[2]?.trim() || null,
          hours: 1,
          entryType: 'lecture',
        });
      }
    }
  }
  return entries;
}

export async function parsePDFTimetable(buffer: Buffer, userId: number): Promise<TimetableEntryInput[]> {
  let text = '';
  try {
    const { pdf } = await import('pdf-parse');
    const data = await pdf(buffer);
    text = data.text;
  } catch (pdfErr) {
    console.warn('pdf-parse extraction failed:', pdfErr);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn('⚠️ ไม่พบ GEMINI_API_KEY — กำลังใช้ Regex fallback สำหรับ PDF');
    return parsePDFRegexFallback(text, userId);
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = `
      คุณเป็นผู้เชี่ยวชาญการอ่านตารางสอนของสถาบันอาชีวศึกษาไทย
      หน้าที่ของคุณคือสกัดข้อมูลตารางสอนจากข้อความดิบ (Raw Text) ที่ดึงมาจากไฟล์ตารางสอน PDF ให้ถูกต้อง 100%
      
      ข้อความดิบที่ดึงมาจาก PDF มีดังนี้:
      """
      ${text}
      """
      
      ให้วิเคราะห์ข้อความและแยกแยะวิชาเรียนในแต่ละวัน โดยยึดหลักเกณฑ์ดังนี้:
      1. วันในสัปดาห์ (day_of_week):
         - 0 = วันจันทร์, 1 = วันอังคาร, 2 = วันพุธ, 3 = วันพฤหัสบดี, 4 = วันศุกร์, 5 = วันเสาร์, 6 = วันอาทิตย์
      2. เวลาและคาบเรียน:
         - กิจกรรมหน้าเสาธง/โฮมรูม ให้เริ่มที่คาบ 0 สิ้นสุดที่คาบ 0 (start_period: 0, end_period: 0)
         - คาบ 1: 08:00 - 09:00, คาบ 2: 09:00 - 10:00, คาบ 3: 10:00 - 11:00, คาบ 4: 11:00 - 12:00
         - คาบ 5: 13:00 - 14:00, คาบ 6: 14:00 - 15:00, คาบ 7: 15:00 - 16:00, คาบ 8: 16:00 - 17:00
         - คาบ 9: 17:00 - 18:00, คาบ 10: 18:00 - 19:00, คาบ 11: 19:00 - 20:00
      3. ค้นหารหัสวิชา (รูปแบบ 5 หลักขีด 4 หลัก เช่น 21909-2011) และจับคู่กับชื่อวิชา ห้องเรียน กลุ่มเรียน และอาจารย์ผู้สอน
      4. แปลงข้อมูลทั้งหมดเป็น JSON array ตามโครงสร้างนี้เท่านั้น:
      [
        {
          "day_of_week": number,
          "start_period": number,
          "end_period": number,
          "subject_code": string or null,
          "subject_name": string or null,
          "room": string or null,
          "group_name": string or null,
          "instructor": string or null,
          "entry_type": "lecture" | "lab" | "activity" | "homeroom"
        }
      ]
      ห้ามมีคำอธิบายประกอบ ให้ตอบกลับมาเป็น JSON array ล้วนๆ ที่สามารถใช้อ้างอิงและ JSON.parse() ได้ทันที
    `;

    const result = await callGeminiWithFallback(genAI, [prompt]);
    const responseText = result.response.text().trim();
    let parsedData: RawAIEntry[];
    try {
      parsedData = JSON.parse(responseText);
    } catch {
      const jsonMatch = responseText.match(/\[[\s\S]*\]/);
      const jsonStr = jsonMatch
        ? jsonMatch[0]
        : responseText.replace(/^```json\s*/, '').replace(/^```\s*/, '').replace(/\s*```$/, '');
      parsedData = JSON.parse(jsonStr);
    }

    if (!Array.isArray(parsedData)) {
      throw new Error('รูปแบบข้อมูลที่ AI ส่งกลับมาไม่ใช่ Array');
    }

    return mapRawAIEntries(parsedData, userId);
  } catch (error) {
    console.error('Failed to parse PDF with Gemini AI, falling back to regex:', error);
    return parsePDFRegexFallback(text, userId);
  }
}

export async function parseImageTimetableWithAI(
  buffer: Buffer,
  mimeType: string,
  userId: number
): Promise<TimetableEntryInput[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new TimetableUploadError(
      'ไม่พบ API Key สำหรับ Gemini AI กรุณาตรวจสอบการตั้งค่า GEMINI_API_KEY ใน Vercel หรือไฟล์ .env',
      400
    );
  }

  let normalizedMime = mimeType;
  if (normalizedMime === 'image/jpg' || normalizedMime === 'image/pjpeg') {
    normalizedMime = 'image/jpeg';
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const prompt = `
    คุณเป็นผู้เชี่ยวชาญการอ่านตารางสอนของสถาบันอาชีวศึกษาไทย
    หน้าที่ของคุณคือสกัดข้อมูลตารางสอนจากภาพให้ถูกต้อง 100% โดยวิเคราะห์และจับคู่ข้อมูลจาก 2 ส่วน:
    1. ตารางสรุปรายวิชา (ด้านบน):
       - มีคอลัมน์: รหัสวิชา, ชื่อรายวิชา, ท. ป. น. ช.
       - ให้สร้างพจนานุกรมจับคู่รหัสวิชา -> ชื่อรายวิชา และจำนวนชั่วโมงเรียน (ช.) เอาไว้ใช้ตรวจสอบเปรียบเทียบเสมอ
       - ห้ามจินตนาการชื่อวิชาเองเด็ดขาด ต้องใช้ชื่อวิชาตรงตามที่สะกดในตารางสรุปด้านบนนี้เท่านั้น
    2. ตารางตารางสอนรายสัปดาห์ (ด้านล่าง):
       - แถวแนวนอนแสดงวันในสัปดาห์ตามลำดับ: 0=จันทร์, 1=อังคาร, 2=พุธ, 3=พฤหัสบดี, 4=ศุกร์, 5=เสาร์, 6=อาทิตย์
       - แม้บางแถวว่างเปล่า ห้ามข้ามหรือเลื่อนวิชาของแถวถัดไปขึ้นมาเด็ดขาด
       - คอลัมน์แนวตั้งแสดงเวลาและตัวเลขคาบเรียน (0=07:30-08:00 กิจกรรมหน้าเสาธง, 1..4=เช้า, พักกลางวัน 12:00-13:00 ข้ามไป, 5..11=บ่าย-ค่ำ)
    แปลงข้อมูลทั้งหมดเป็น JSON array ตามโครงสร้างนี้เท่านั้น:
    [
      {
        "day_of_week": number,
        "start_period": number,
        "end_period": number,
        "subject_code": string or null,
        "subject_name": string or null,
        "room": string or null,
        "group_name": string or null,
        "instructor": string or null,
        "entry_type": "lecture" | "lab" | "activity" | "homeroom"
      }
    ]
    ห้ามมีคำอธิบายประกอบหรือการอธิบายเพิ่มเติม ห้ามมี Markdown code block (\`\`\`json) ให้ตอบกลับมาเป็น JSON array ล้วนๆ
  `;

  const imageParts = [
    {
      inlineData: {
        data: buffer.toString('base64'),
        mimeType: normalizedMime,
      },
    },
  ];

  try {
    const result = await callGeminiWithFallback(genAI, [prompt, ...imageParts]);
    const responseText = result.response.text().trim();
    let data: RawAIEntry[];
    try {
      data = JSON.parse(responseText);
    } catch {
      const jsonMatch = responseText.match(/\[[\s\S]*\]/);
      const jsonStr = jsonMatch
        ? jsonMatch[0]
        : responseText.replace(/^```json\s*/, '').replace(/^```\s*/, '').replace(/\s*```$/, '');
      data = JSON.parse(jsonStr);
    }

    if (!Array.isArray(data)) {
      throw new Error('รูปแบบข้อมูลที่ AI ส่งกลับมาไม่ใช่ Array');
    }

    return mapRawAIEntries(data, userId);
  } catch (error: unknown) {
    console.error('Gemini AI Parsing Error:', error);
    const msg = error instanceof Error ? error.message : 'Unknown';
    throw new TimetableUploadError('AI ไม่สามารถวิเคราะห์ตารางสอนจากรูปภาพนี้ได้: ' + msg, 400);
  }
}

function periodsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

function formatSubjectLabel(entry: TimeSlotComparable): string | null {
  if (entry.subjectCode && entry.subjectName) return `${entry.subjectCode} ${entry.subjectName}`;
  return entry.subjectName || entry.subjectCode || null;
}

/**
 * Detects time slot overlaps within the incoming timetable entries and (optionally)
 * against existing entries already stored in the target semester.
 */
export function detectTimeSlotConflicts(
  incoming: TimeSlotComparable[],
  existing: TimeSlotComparable[] = []
): TimeSlotConflict[] {
  const conflicts: TimeSlotConflict[] = [];

  // 1. Intra-file overlaps
  for (let i = 0; i < incoming.length; i++) {
    for (let j = i + 1; j < incoming.length; j++) {
      const a = incoming[i];
      const b = incoming[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (periodsOverlap(a.startPeriod, a.endPeriod, b.startPeriod, b.endPeriod)) {
        conflicts.push({
          source: 'intra_file',
          dayOfWeek: b.dayOfWeek,
          incomingStartPeriod: b.startPeriod,
          incomingEndPeriod: b.endPeriod,
          incomingSubject: formatSubjectLabel(b),
          conflictingStartPeriod: a.startPeriod,
          conflictingEndPeriod: a.endPeriod,
          conflictingSubject: formatSubjectLabel(a),
        });
      }
    }
  }

  // 2. Overlaps against existing timetable entries (when appending rather than replacing)
  for (const inc of incoming) {
    for (const ex of existing) {
      if (inc.dayOfWeek !== ex.dayOfWeek) continue;
      if (periodsOverlap(inc.startPeriod, inc.endPeriod, ex.startPeriod, ex.endPeriod)) {
        conflicts.push({
          source: 'existing_timetable',
          dayOfWeek: inc.dayOfWeek,
          incomingStartPeriod: inc.startPeriod,
          incomingEndPeriod: inc.endPeriod,
          incomingSubject: formatSubjectLabel(inc),
          conflictingStartPeriod: ex.startPeriod,
          conflictingEndPeriod: ex.endPeriod,
          conflictingSubject: formatSubjectLabel(ex),
        });
      }
    }
  }

  return conflicts;
}

export interface ProcessTimetableUploadParams {
  userId: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  timetableName?: string;
  semester?: string | null;
  semesterIdInput?: string | number | null;
  replace: boolean;
}

export interface ProcessTimetableUploadResult {
  count: number;
  conflicts: TimeSlotConflict[];
}

/**
 * Parses an uploaded CSV/Excel/PDF/Image file, resolves semester ownership,
 * checks time slot conflicts, and persists entries atomically via prisma.$transaction.
 */
export async function processTimetableUpload(
  params: ProcessTimetableUploadParams
): Promise<ProcessTimetableUploadResult> {
  const { userId, fileName, mimeType, buffer, replace } = params;
  const lowerName = fileName.toLowerCase();

  let entries: TimetableEntryInput[] = [];
  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
    entries = await parseExcelTimetable(buffer, userId);
  } else if (mimeType === 'text/csv' || mimeType === 'application/vnd.ms-excel' || lowerName.endsWith('.csv')) {
    const content = buffer.toString('utf-8');
    entries = parseCSVTimetable(content, userId);
  } else if (mimeType === 'application/pdf' || lowerName.endsWith('.pdf')) {
    entries = await parsePDFTimetable(buffer, userId);
  } else if (mimeType.startsWith('image/')) {
    entries = await parseImageTimetableWithAI(buffer, mimeType, userId);
  } else {
    throw new TimetableUploadError('รองรับเฉพาะไฟล์ CSV, Excel (.xlsx), PDF หรือรูปภาพ (JPG, PNG) เท่านั้น', 400);
  }

  if (entries.length === 0) {
    throw new TimetableUploadError('ไม่พบข้อมูลตารางสอนในไฟล์ — กรุณาตรวจสอบความถูกต้องของไฟล์', 400);
  }

  let resolvedSemesterId: number | null = null;
  if (params.semesterIdInput) {
    const parsed = Number(params.semesterIdInput);
    if (!isNaN(parsed) && parsed > 0) {
      const ownedSemester = await prisma.semester.findFirst({
        where: { id: parsed, userId },
        select: { id: true },
      });
      if (!ownedSemester) {
        throw new TimetableUploadError('Target semester not found or unauthorized', 403);
      }
      resolvedSemesterId = parsed;
    }
  } else {
    resolvedSemesterId = await getActiveSemesterId(userId);
  }

  const timetableName = params.timetableName || 'ตารางสอน';
  const semester = params.semester || null;
  const preparedEntries = entries.map((e) => ({
    ...e,
    timetableName,
    semester,
    semesterId: resolvedSemesterId || null,
  }));

  let conflicts: TimeSlotConflict[] = [];
  let createdCount = 0;

  await prisma.$transaction(async (tx) => {
    if (replace) {
      conflicts = detectTimeSlotConflicts(preparedEntries);
      await tx.weeklySchedule.deleteMany({
        where: {
          userId,
          semesterId: resolvedSemesterId ?? null,
        },
      });
    } else {
      const existingEntries = await tx.weeklySchedule.findMany({
        where: {
          userId,
          semesterId: resolvedSemesterId ?? null,
        },
        select: {
          dayOfWeek: true,
          startPeriod: true,
          endPeriod: true,
          subjectCode: true,
          subjectName: true,
        },
      });
      conflicts = detectTimeSlotConflicts(preparedEntries, existingEntries);
    }

    const created = await tx.weeklySchedule.createMany({ data: preparedEntries });
    createdCount = created.count;
  });

  invalidateCache(userCacheKey(userId, 'timetable'));
  invalidateCache(userCacheKey(userId, 'dashboard'));
  invalidateCache(userCacheKey(userId, 'schedules'));

  return {
    count: createdCount,
    conflicts,
  };
}
