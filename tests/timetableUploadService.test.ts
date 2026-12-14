import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';

const { mockPrisma, mockCacheInvalidate, mockGetActiveSemesterId } = vi.hoisted(() => {
  const mockPrisma = {
    semester: {
      findFirst: vi.fn(),
    },
    weeklySchedule: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
  };
  return {
    mockPrisma,
    mockCacheInvalidate: vi.fn(),
    mockGetActiveSemesterId: vi.fn(async () => 10),
  };
});

vi.mock('@/lib/prisma', () => ({
  default: mockPrisma,
}));

vi.mock('@/lib/cache', () => ({
  invalidateCache: mockCacheInvalidate,
  userCacheKey: (...parts: (string | number)[]) => parts.join(':'),
}));

vi.mock('@/lib/semester', () => ({
  getActiveSemesterId: mockGetActiveSemesterId,
}));

import {
  mapTimetableColumns,
  parseCSVTimetable,
  parseExcelTimetable,
  detectTimeSlotConflicts,
  processTimetableUpload,
  TimetableUploadError,
} from '@/lib/timetable/uploadParserService';

describe('timetableUploadParserService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps Thai and English column header aliases correctly', () => {
    const map = mapTimetableColumns(['วัน', 'คาบเริ่ม', 'คาบสิ้นสุด', 'รหัสวิชา', 'ชื่อวิชา', 'ห้อง', 'กลุ่ม', 'ประเภท', 'อาจารย์']);
    expect(map).toEqual({
      day: 0,
      start_period: 1,
      end_period: 2,
      subject_code: 3,
      subject_name: 4,
      room: 5,
      group_name: 6,
      entry_type: 7,
      instructor: 8,
    });
  });

  it('parses UTF-8 BOM CSV timetable rows and computes hours and entryType', () => {
    const csv = '\uFEFFวัน,คาบเริ่ม,คาบสิ้นสุด,รหัสวิชา,ชื่อวิชา,ห้อง,กลุ่ม,ประเภท,อาจารย์\n' +
      'จันทร์,2,4,20001-1005,คอมพิวเตอร์เบื้องต้น,734,ปวช.1/1,ปฏิบัติ,อ.สมชาย\n' +
      'อังคาร,0,0,20000-1101,กิจกรรมหน้าเสาธง,หน้าเสาธง,ปวช.1/1,โฮมรูม,ครูที่ปรึกษา';

    const entries = parseCSVTimetable(csv, 99);
    expect(entries).toHaveLength(2);

    expect(entries[0]).toMatchObject({
      userId: 99,
      dayOfWeek: 0,
      startPeriod: 2,
      endPeriod: 4,
      subjectCode: '20001-1005',
      subjectName: 'คอมพิวเตอร์เบื้องต้น',
      room: '734',
      groupName: 'ปวช.1/1',
      instructor: 'อ.สมชาย',
      hours: 3,
      entryType: 'lab',
    });

    expect(entries[1]).toMatchObject({
      dayOfWeek: 1,
      startPeriod: 0,
      endPeriod: 0,
      hours: 0,
      entryType: 'homeroom',
    });
  });

  it('throws TimetableUploadError when CSV lacks required "วัน" column', () => {
    expect(() => parseCSVTimetable('subject,room\nMath,101', 1)).toThrow(TimetableUploadError);
  });

  it('parses Excel (.xlsx) buffer into normalized timetable entries', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['day', 'start_period', 'end_period', 'subject_code', 'subject_name', 'room', 'entry_type'],
      ['wednesday', 5, 7, '30901-1001', 'Web Development', 'LAB-2', 'lab'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Schedule');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const entries = await parseExcelTimetable(buffer, 7);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      userId: 7,
      dayOfWeek: 2,
      startPeriod: 5,
      endPeriod: 7,
      subjectCode: '30901-1001',
      subjectName: 'Web Development',
      room: 'LAB-2',
      hours: 3,
      entryType: 'lab',
    });
  });

  it('detects both intra-file and existing timetable time slot conflicts', () => {
    const incoming = [
      { dayOfWeek: 0, startPeriod: 1, endPeriod: 3, subjectCode: 'A101', subjectName: 'Math' },
      { dayOfWeek: 0, startPeriod: 3, endPeriod: 4, subjectCode: 'B102', subjectName: 'Science' },
      { dayOfWeek: 1, startPeriod: 1, endPeriod: 2, subjectCode: 'C103', subjectName: 'English' },
    ];
    const existing = [
      { dayOfWeek: 1, startPeriod: 2, endPeriod: 4, subjectCode: 'D104', subjectName: 'Thai' },
      { dayOfWeek: 2, startPeriod: 1, endPeriod: 2, subjectCode: 'E105', subjectName: 'History' },
    ];

    const conflicts = detectTimeSlotConflicts(incoming, existing);
    expect(conflicts).toHaveLength(2);
    expect(conflicts[0]).toMatchObject({
      source: 'intra_file',
      dayOfWeek: 0,
      incomingSubject: 'B102 Science',
      conflictingSubject: 'A101 Math',
    });
    expect(conflicts[1]).toMatchObject({
      source: 'existing_timetable',
      dayOfWeek: 1,
      incomingSubject: 'C103 English',
      conflictingSubject: 'D104 Thai',
    });
  });

  it('runs replace upload atomically inside prisma.$transaction and invalidates caches', async () => {
    mockPrisma.weeklySchedule.deleteMany.mockResolvedValueOnce({ count: 3 });
    mockPrisma.weeklySchedule.createMany.mockResolvedValueOnce({ count: 2 });

    const csv = 'วัน,คาบเริ่ม,คาบสิ้นสุด,รหัสวิชา,ชื่อวิชา\nจันทร์,1,2,20001-1001,ไทย\nอังคาร,1,2,20001-1002,อังกฤษ';
    const result = await processTimetableUpload({
      userId: 5,
      fileName: 'schedule.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
      replace: true,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.weeklySchedule.deleteMany).toHaveBeenCalledWith({
      where: { userId: 5, semesterId: 10 },
    });
    expect(mockPrisma.weeklySchedule.createMany).toHaveBeenCalled();
    expect(result).toEqual({ count: 2, conflicts: [] });
    expect(mockCacheInvalidate).toHaveBeenCalledWith('5:timetable');
    expect(mockCacheInvalidate).toHaveBeenCalledWith('5:dashboard');
    expect(mockCacheInvalidate).toHaveBeenCalledWith('5:schedules');
  });

  it('returns conflict diagnostics when appending over overlapping existing slots', async () => {
    mockPrisma.weeklySchedule.findMany.mockResolvedValueOnce([
      { dayOfWeek: 0, startPeriod: 2, endPeriod: 4, subjectCode: 'OLD-01', subjectName: 'Old Subject' },
    ]);
    mockPrisma.weeklySchedule.createMany.mockResolvedValueOnce({ count: 1 });

    const csv = 'วัน,คาบเริ่ม,คาบสิ้นสุด,รหัสวิชา,ชื่อวิชา\nจันทร์,3,5,NEW-02,New Subject';
    const result = await processTimetableUpload({
      userId: 5,
      fileName: 'append.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
      replace: false,
    });

    expect(result.count).toBe(1);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].source).toBe('existing_timetable');
  });

  it('rejects unauthorized target semester_id with 403 TimetableUploadError', async () => {
    mockPrisma.semester.findFirst.mockResolvedValueOnce(null);
    const csv = 'วัน,คาบเริ่ม,คาบสิ้นสุด,รหัสวิชา,ชื่อวิชา\nจันทร์,1,2,20001-1001,ไทย';

    await expect(
      processTimetableUpload({
        userId: 5,
        fileName: 'schedule.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf-8'),
        semesterIdInput: 999,
        replace: false,
      })
    ).rejects.toMatchObject({ status: 403 });
  });
});
