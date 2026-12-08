export type SubmissionStatusType = 'missing' | 'submitted' | 'late' | 'excused';

/**
 * Resolves the effective submission status of a student's weekly assignment,
 * maintaining backward compatibility with legacy records where only `assignmentScore > 0` was stored.
 */
export function resolveSubmissionStatus(params: {
  submissionStatus?: string | null;
  assignmentScore?: unknown;
}): SubmissionStatusType {
  const rawStatus = params.submissionStatus;
  if (rawStatus === 'submitted' || rawStatus === 'late' || rawStatus === 'excused') {
    return rawStatus;
  }

  const scoreNum =
    params.assignmentScore !== null &&
    params.assignmentScore !== undefined &&
    params.assignmentScore !== ''
      ? Number(params.assignmentScore)
      : null;

  if (scoreNum !== null && Number.isFinite(scoreNum) && scoreNum > 0) {
    return 'submitted';
  }

  return 'missing';
}

export function isSubmissionCompleted(status: SubmissionStatusType): boolean {
  return status === 'submitted' || status === 'late';
}

export function isSubmissionMissing(status: SubmissionStatusType, maxAssignmentScore: number): boolean {
  return maxAssignmentScore > 0 && status === 'missing';
}
