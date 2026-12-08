import { describe, it, expect } from 'vitest';
import {
  resolveSubmissionStatus,
  isSubmissionCompleted,
  isSubmissionMissing,
} from '@/lib/submissionStatus';
import {
  SaveAssignmentMetaSchema,
  SaveAssignmentSubmissionsSchema,
} from '@/lib/validation';

describe('submissionStatus helpers', () => {
  it('respects explicit submitted, late, and excused statuses even when score is null or 0', () => {
    expect(resolveSubmissionStatus({ submissionStatus: 'submitted', assignmentScore: null })).toBe('submitted');
    expect(resolveSubmissionStatus({ submissionStatus: 'late', assignmentScore: 0 })).toBe('late');
    expect(resolveSubmissionStatus({ submissionStatus: 'excused', assignmentScore: null })).toBe('excused');
  });

  it('falls back to submitted for legacy records with positive assignmentScore', () => {
    expect(resolveSubmissionStatus({ submissionStatus: 'missing', assignmentScore: 8.5 })).toBe('submitted');
    expect(resolveSubmissionStatus({ submissionStatus: undefined, assignmentScore: '5' })).toBe('submitted');
  });

  it('returns missing when status is missing/unset and score is 0 or null', () => {
    expect(resolveSubmissionStatus({ submissionStatus: 'missing', assignmentScore: 0 })).toBe('missing');
    expect(resolveSubmissionStatus({ submissionStatus: null, assignmentScore: null })).toBe('missing');
  });

  it('identifies completed and missing statuses accurately', () => {
    expect(isSubmissionCompleted('submitted')).toBe(true);
    expect(isSubmissionCompleted('late')).toBe(true);
    expect(isSubmissionCompleted('missing')).toBe(false);
    expect(isSubmissionCompleted('excused')).toBe(false);

    expect(isSubmissionMissing('missing', 10)).toBe(true);
    expect(isSubmissionMissing('missing', 0)).toBe(false);
    expect(isSubmissionMissing('excused', 10)).toBe(false);
    expect(isSubmissionMissing('submitted', 10)).toBe(false);
    expect(isSubmissionMissing('late', 10)).toBe(false);
  });

  it('validates SaveAssignmentMetaSchema and SaveAssignmentSubmissionsSchema', () => {
    const validMeta = SaveAssignmentMetaSchema.safeParse({
      classroom_id: 1,
      lesson_number: 3,
      assignment_title: 'ใบงานที่ 3',
      due_date: '2026-12-15',
      is_published: true,
      max_assignment_score: 10,
    });
    expect(validMeta.success).toBe(true);

    const invalidDate = SaveAssignmentMetaSchema.safeParse({
      classroom_id: 1,
      lesson_number: 3,
      due_date: 'not-a-date',
    });
    expect(invalidDate.success).toBe(false);

    const validSubs = SaveAssignmentSubmissionsSchema.safeParse({
      classroom_id: 1,
      submissions: [
        { student_id: 10, lesson_number: 3, submission_status: 'late', submission_note: 'ส่งหลังคาบ' },
      ],
    });
    expect(validSubs.success).toBe(true);
  });
});
