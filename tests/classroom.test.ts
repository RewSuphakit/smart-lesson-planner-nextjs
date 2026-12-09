import { describe, it, expect } from 'vitest';
import { matchInitialClassroomsForSemester } from '@/lib/classroom';

describe('matchInitialClassroomsForSemester', () => {
  it('returns undefined when initialClassrooms is undefined or empty', () => {
    expect(matchInitialClassroomsForSemester(undefined, 1)).toBeUndefined();
    expect(matchInitialClassroomsForSemester([], 1)).toBeUndefined();
  });

  it('returns initialClassrooms when activeSemesterId is null or undefined', () => {
    const items = [{ id: 1, name: 'Room A', semester_id: 1 }];
    expect(matchInitialClassroomsForSemester(items, null)).toEqual(items);
    expect(matchInitialClassroomsForSemester(items, undefined)).toEqual(items);
  });

  it('returns initialClassrooms only if entries match activeSemesterId', () => {
    const term1Rooms = [
      { id: 1, name: 'Math T1', semester_id: 1 },
      { id: 2, name: 'Sci T1', semester_id: 1 },
    ];
    expect(matchInitialClassroomsForSemester(term1Rooms, 1)).toEqual(term1Rooms);
    expect(matchInitialClassroomsForSemester(term1Rooms, 2)).toBeUndefined();
  });
});
