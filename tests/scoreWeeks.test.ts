import { describe, it, expect } from 'vitest';
import { calculateScoreWeekDates, formatThaiFullDateHeader } from '@/components/pages/scores/types';

describe('calculateScoreWeekDates', () => {
  it('advances monotonically without duplicating W5 and W6 when actual check-ins start 1 week after semesterStartDate', () => {
    // Term starts Mon 2026-11-02 -> Friday teaching day = 2026-11-06 (formula W6 = 2026-12-11)
    // Actual attendance started 1 week later: 5 Fridays ending on 2026-12-11
    const weekDates = calculateScoreWeekDates({
      semesterStartDate: '2026-11-02',
      teachingDays: [4], // Friday (0=Mon .. 6=Sun)
      totalWeeks: 8,
      actualAttendanceDates: [
        '2026-11-13',
        '2026-11-20',
        '2026-11-27',
        '2026-12-04',
        '2026-12-11',
      ],
    });

    expect(weekDates[5]).toBe('2026-12-11');
    expect(weekDates[6]).toBe('2026-12-18');
    expect(weekDates[7]).toBe('2026-12-25');
    expect(weekDates[8]).toBe('2027-01-01');

    // Ensure every week date is strictly increasing and unique
    const values = Object.values(weekDates);
    expect(new Set(values).size).toBe(values.length);
    for (let i = 1; i < values.length; i++) {
      expect(values[i] > values[i - 1]).toBe(true);
    }
  });

  it('skips same-week fallback collisions after a mid-week check-in and stays on regular teaching day', () => {
    const weekDates = calculateScoreWeekDates({
      semesterStartDate: '2026-11-02',
      teachingDays: [4], // Friday
      totalWeeks: 6,
      actualAttendanceDates: [
        '2026-11-13',
        '2026-11-20',
        '2026-11-27',
        '2026-12-04',
        '2026-12-09', // Wednesday makeup check-in
      ],
    });

    expect(weekDates[5]).toBe('2026-12-09');
    expect(weekDates[6]).toBe('2026-12-18');
  });

  it('formats YYYY-MM-DD Thai headers accurately in UTC', () => {
    const formatted = formatThaiFullDateHeader('2026-12-11');
    expect(formatted).toEqual({
      dayName: 'ศ.',
      label: 'ศ. 11 ธ.ค.',
      shortLabel: '11 ธ.ค.',
    });
  });
});
