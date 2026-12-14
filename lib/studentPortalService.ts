import prisma from '@/lib/prisma';
import { resolveTargetWeeks, resolveCurrentTeachingWeek } from '@/lib/semester';
import { invalidateCache, userCacheKey } from '@/lib/cache';
import { getAttendanceConfig, computeAbsentConversion } from '@/lib/formatters';
import {
  extractClassroomWeights,
  normalizeGradeCriteria,
  calculateStudentGradeSummary,
} from '@/lib/gradeCalculator';
import {
  persistAvatarDataUri,
  removeAvatarFileIfLocal,
  resolveStudentAvatarUrl,
  isStoredLocalAvatar,
} from '@/lib/avatarStorage';
import { isValidStudentVerifyInput, matchesStudentNameVerification } from '@/lib/studentVerification';

export interface PortalSessionData {
  studentCode: string;
  studentIds?: number[];
}

export interface LookupStudentPortalParams {
  code: string;
  verifyName: string;
  classroomIdParam: unknown;
  existingSession: PortalSessionData | null;
}

export type LookupStudentPortalResult =
  | {
      outcome: 'error';
      status: number;
      body: Record<string, unknown>;
    }
  | {
      outcome: 'multiple_classrooms' | 'classroom_disabled' | 'success';
      status: number;
      body: Record<string, unknown>;
      sessionPayload: {
        code: string;
        verifiedStudentIds: number[];
      };
    };

export interface UpdatePortalAvatarParams {
  studentCode: string;
  removeAvatar: boolean;
  rawAvatarInput?: unknown;
  verifiedSession: PortalSessionData | null;
  authUserId: number | null;
}

export type UpdatePortalAvatarResult =
  | { success: true; status: number; body: { message: string; avatar: string | null } }
  | { success: false; status: number; message: string };

async function loadAvatarUrl(student: { id: number; updatedAt: Date }): Promise<string | null> {
  const row = await prisma.student.findUnique({
    where: { id: student.id },
    select: { avatar: true },
  });
  return resolveStudentAvatarUrl(student.id, row?.avatar ?? null, student.updatedAt);
}

/**
 * Queries and computes all student portal data (identity check, classrooms, grades, attendance, weekly lessons).
 */
export async function lookupStudentPortalData(
  params: LookupStudentPortalParams
): Promise<LookupStudentPortalResult> {
  const { code, verifyName, classroomIdParam, existingSession } = params;

  const hasActiveSessionForCode = Boolean(
    existingSession &&
      existingSession.studentCode.trim().toLowerCase() === code.toLowerCase() &&
      existingSession.studentIds &&
      existingSession.studentIds.length > 0
  );

  if (!hasActiveSessionForCode && !isValidStudentVerifyInput(verifyName)) {
    return {
      outcome: 'error',
      status: 400,
      body: { message: 'กรุณาระบุชื่อหรือนามสกุล (อย่างน้อย 2 ตัวอักษร) เพื่อยืนยันตัวตน' },
    };
  }

  const rawMatchingStudents = await prisma.student.findMany({
    where: {
      studentCode: code,
    },
    select: {
      id: true,
      name: true,
      studentCode: true,
      gradeLevel: true,
      midtermScore: true,
      finalScore: true,
      examStatus: true,
      affectiveScore: true,
      updatedAt: true,
      classroom: {
        select: {
          id: true,
          userId: true,
          name: true,
          description: true,
          isPortalEnabled: true,
          curriculumType: true,
          totalWeeks: true,
          semesterStartDate: true,
          assignmentWeight: true,
          postTestWeight: true,
          affectiveWeight: true,
          lateDeductionScore: true,
          absentDeductionScore: true,
          midtermWeight: true,
          finalWeight: true,
          midtermMaxScore: true,
          finalMaxScore: true,
          lateToAbsentRatio: true,
          leaveToAbsentRatio: true,
          totalClasses: true,
          minAttendancePercent: true,
          user: {
            select: {
              name: true,
            },
          },
          semester: {
            select: {
              startDate: true,
            },
          },
        },
      },
    },
    orderBy: { id: 'asc' },
  });

  const matchingStudents = verifyName
    ? rawMatchingStudents.filter((s) => matchesStudentNameVerification(s.name, verifyName))
    : hasActiveSessionForCode
      ? rawMatchingStudents.filter((s) => existingSession!.studentIds!.includes(s.id))
      : [];

  if (matchingStudents.length === 0) {
    return {
      outcome: 'error',
      status: 404,
      body: { message: 'ไม่พบข้อมูลนักเรียน หรือรหัสประจำตัวและชื่อ-นามสกุลไม่ตรงกัน' },
    };
  }

  const verifiedStudentIds = matchingStudents.map((s) => s.id);
  const validClassrooms = matchingStudents.filter((s) => s.classroom !== null);
  if (validClassrooms.length === 0) {
    return {
      outcome: 'error',
      status: 404,
      body: { message: 'นักเรียนยังไม่ได้ถูกจัดให้อยู่ในห้องเรียนหรือรายวิชาใด' },
    };
  }

  const hasAnyOpenClassroom = validClassrooms.some((s) => s.classroom!.isPortalEnabled);
  if (!hasAnyOpenClassroom) {
    return {
      outcome: 'error',
      status: 403,
      body: {
        status: 'portal_disabled',
        message: 'ครูผู้สอนปิดระบบตรวจสอบผลการเรียนชั่วคราวในขณะนี้ กรุณาติดต่อครูประจำวิชา',
      },
    };
  }

  if (validClassrooms.length > 1 && !classroomIdParam) {
    const firstStudentAvatar = await loadAvatarUrl(matchingStudents[0]);
    return {
      outcome: 'multiple_classrooms',
      status: 200,
      body: {
        status: 'multiple_classrooms',
        student: {
          id: matchingStudents[0].id,
          name: matchingStudents[0].name,
          student_code: matchingStudents[0].studentCode,
          avatar: firstStudentAvatar,
        },
        classrooms: validClassrooms.map((s) => ({
          student_id: s.id,
          classroom_id: s.classroom!.id,
          classroom_name: s.classroom!.name,
          description: s.classroom!.description,
          teacher_name: s.classroom!.user.name,
          grade_level: s.gradeLevel,
          is_portal_enabled: s.classroom!.isPortalEnabled,
        })),
      },
      sessionPayload: {
        code,
        verifiedStudentIds,
      },
    };
  }

  let targetStudent = validClassrooms[0];
  if (classroomIdParam) {
    const parsedId = Number(classroomIdParam);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      return {
        outcome: 'error',
        status: 400,
        body: { message: 'รหัสห้องเรียนไม่ถูกต้อง' },
      };
    }
    const found = validClassrooms.find((s) => s.classroom!.id === parsedId);
    if (!found) {
      return {
        outcome: 'error',
        status: 404,
        body: { message: 'ไม่พบรายวิชานี้ในข้อมูลของนักเรียน' },
      };
    }
    targetStudent = found;
  }

  const classroom = targetStudent.classroom!;

  if (!classroom.isPortalEnabled) {
    const targetAvatar = await loadAvatarUrl(targetStudent);
    return {
      outcome: 'classroom_disabled',
      status: 200,
      body: {
        status: 'portal_disabled',
        student: {
          id: targetStudent.id,
          name: targetStudent.name,
          grade_level: targetStudent.gradeLevel,
          avatar: targetAvatar,
        },
        classroom: {
          id: classroom.id,
          name: classroom.name,
          description: classroom.description,
          teacher_name: classroom.user.name,
          curriculum_type: classroom.curriculumType,
          is_portal_enabled: false,
        },
        all_classrooms: validClassrooms.map((s) => ({
          student_id: s.id,
          classroom_id: s.classroom!.id,
          classroom_name: s.classroom!.name,
          description: s.classroom!.description,
          teacher_name: s.classroom!.user.name,
          grade_level: s.gradeLevel,
          is_portal_enabled: s.classroom!.isPortalEnabled,
        })),
      },
      sessionPayload: {
        code,
        verifiedStudentIds,
      },
    };
  }

  const numericClassroomId = classroom.id;
  const studentId = targetStudent.id;
  const targetWeeks = resolveTargetWeeks(classroom);

  const weightsConfig = extractClassroomWeights(classroom);
  const {
    assignmentWeight: weightAssign,
    postTestWeight: weightPostTest,
    affectiveWeight: weightAffective,
    midtermWeight: weightMidterm,
    finalWeight: weightFinal,
    midtermMaxScore: maxMidtermScore,
    finalMaxScore: maxFinalScore,
    totalWeightSum,
  } = weightsConfig;

  const attConfig = getAttendanceConfig(classroom);
  const totalClasses = attConfig.totalClasses;
  const minAttPercent = attConfig.minAttendancePercent;

  const [
    structures,
    studentScores,
    attendanceRecords,
    dbCriteria,
    latestScoreInClassroom,
    classroomAttendanceDates,
    classroomWeeklySchedules,
    activeSemester,
    targetAvatarUrl,
  ] = await Promise.all([
    prisma.scoreStructure.findMany({
      where: { classroomId: numericClassroomId },
      select: { lessonNumber: true, lessonName: true, maxAssignmentScore: true, maxPostTestScore: true },
      orderBy: { lessonNumber: 'asc' },
    }),
    prisma.studentScore.findMany({
      where: { studentId, classroomId: numericClassroomId },
      select: { lessonNumber: true, assignmentScore: true, postTestScore: true },
      orderBy: { lessonNumber: 'asc' },
    }),
    prisma.attendance.findMany({
      where: { studentId, classroomId: numericClassroomId },
      select: { id: true, date: true, status: true },
      orderBy: { date: 'desc' },
    }),
    prisma.gradeCriteria.findMany({
      where: { classroomId: numericClassroomId },
      select: { grade: true, minScore: true },
      orderBy: { minScore: 'desc' },
    }),
    prisma.studentScore.findFirst({
      where: {
        classroomId: numericClassroomId,
        OR: [
          { assignmentScore: { not: null, gt: 0 } },
          { postTestScore: { not: null, gt: 0 } },
        ],
      },
      orderBy: { lessonNumber: 'desc' },
      select: { lessonNumber: true },
    }),
    prisma.attendance.findMany({
      where: { classroomId: numericClassroomId },
      select: { date: true },
      distinct: ['date'],
      orderBy: { date: 'asc' },
    }),
    prisma.weeklySchedule.findMany({
      where: { classroomId: numericClassroomId },
      select: { dayOfWeek: true },
    }),
    prisma.semester.findFirst({
      where: { userId: classroom.userId, isActive: true },
      select: { startDate: true },
    }),
    loadAvatarUrl(targetStudent),
  ]);

  const earliestAttendanceDate = classroomAttendanceDates.length > 0 ? classroomAttendanceDates[0].date : null;
  const effectiveStartDate =
    classroom.semesterStartDate ||
    classroom.semester?.startDate ||
    activeSemester?.startDate ||
    earliestAttendanceDate;

  let highestScoredWeek = latestScoreInClassroom?.lessonNumber || 0;
  for (const sc of studentScores) {
    if (
      (sc.assignmentScore !== null && Number(sc.assignmentScore) > 0) ||
      (sc.postTestScore !== null && Number(sc.postTestScore) > 0)
    ) {
      if (sc.lessonNumber > highestScoredWeek) highestScoredWeek = sc.lessonNumber;
    }
  }

  const timetableDays = Array.from(new Set(classroomWeeklySchedules.map((ws) => ws.dayOfWeek)));

  const currentTeachingWeek = resolveCurrentTeachingWeek({
    startDate: effectiveStartDate,
    totalWeeks: targetWeeks,
    highestScoredWeek,
    attendanceDatesCount: classroomAttendanceDates.length,
    timetableDays,
  });

  const activeStructures = structures.filter((st) => st.lessonNumber <= targetWeeks);
  let maxAssignRaw = activeStructures.reduce((sum, st) => sum + Number(st.maxAssignmentScore ?? 0), 0);
  let maxPostTestRaw = activeStructures.reduce((sum, st) => sum + Number(st.maxPostTestScore ?? 0), 0);

  if (maxAssignRaw === 0) maxAssignRaw = targetWeeks * 10;
  if (maxPostTestRaw === 0) maxPostTestRaw = targetWeeks * 10;

  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let leaveCount = 0;

  for (const a of attendanceRecords) {
    if (a.status === 'present') presentCount++;
    else if (a.status === 'late') lateCount++;
    else if (a.status === 'absent') absentCount++;
    else if (a.status === 'leave') leaveCount++;
  }

  const attConv = computeAbsentConversion(
    { absent: absentCount, late: lateCount, leave: leaveCount },
    attConfig
  );
  const totalConverted = attConv.totalConverted;
  const maxAllowedAbsences = attConv.maxAllowedAbsences;
  const remainingAbsences = attConv.remaining;
  const isF = attConv.isF;
  const attendancePercent = attConv.attendancePercent;

  let attendanceRiskStatus: 'safe' | 'warning' | 'critical' = 'safe';
  if (isF || remainingAbsences < 0) {
    attendanceRiskStatus = 'critical';
  } else if (remainingAbsences <= 2) {
    attendanceRiskStatus = 'warning';
  }

  const scoresMap = new Map<number, { assignmentScore: number | null; postTestScore: number | null }>();
  for (const sc of studentScores) {
    scoresMap.set(sc.lessonNumber, {
      assignmentScore: sc.assignmentScore !== null ? Number(sc.assignmentScore) : null,
      postTestScore: sc.postTestScore !== null ? Number(sc.postTestScore) : null,
    });
  }

  const structureMap = new Map<number, (typeof structures)[0]>();
  for (const st of structures) {
    structureMap.set(st.lessonNumber, st);
  }

  let sumAssignRaw = 0;
  let sumPostTestRaw = 0;
  const weeklyLessons = [];

  for (let w = 1; w <= currentTeachingWeek; w++) {
    const st = structureMap.get(w);
    const sc = scoresMap.get(w);

    const maxAssignment = st ? Number(st.maxAssignmentScore ?? 0) : 10;
    const maxPostTest = st ? Number(st.maxPostTestScore ?? 0) : 10;
    const assignmentScore = sc?.assignmentScore ?? null;
    const postTestScore = sc?.postTestScore ?? null;

    if (assignmentScore !== null) sumAssignRaw += assignmentScore;
    if (postTestScore !== null) sumPostTestRaw += postTestScore;

    const isAssignmentSubmitted = assignmentScore !== null && assignmentScore > 0;
    const isMissingAssignment = maxAssignment > 0 && !isAssignmentSubmitted;

    weeklyLessons.push({
      lesson_number: w,
      lesson_name: st?.lessonName || `สัปดาห์ที่ ${w}`,
      max_assignment: maxAssignment,
      max_post_test: maxPostTest,
      assignment_score: assignmentScore,
      post_test_score: postTestScore,
      is_submitted: isAssignmentSubmitted,
      is_missing: isMissingAssignment,
    });
  }

  for (const [lessonNum, sc] of scoresMap.entries()) {
    if (lessonNum > currentTeachingWeek && lessonNum <= targetWeeks) {
      if (sc.assignmentScore !== null) sumAssignRaw += sc.assignmentScore;
      if (sc.postTestScore !== null) sumPostTestRaw += sc.postTestScore;
    }
  }

  const criteria = normalizeGradeCriteria(dbCriteria);
  const calc = calculateStudentGradeSummary({
    sumAssignRaw,
    maxAssignRaw,
    sumPostTestRaw,
    maxPostTestRaw,
    midtermScore: targetStudent.midtermScore,
    finalScore: targetStudent.finalScore,
    examStatus: targetStudent.examStatus,
    baseAffectiveScore: targetStudent.affectiveScore,
    absentCount,
    lateCount,
    isF,
    weights: weightsConfig,
    criteria,
  });

  return {
    outcome: 'success',
    status: 200,
    body: {
      status: 'success',
      student: {
        id: targetStudent.id,
        name: targetStudent.name,
        student_code: targetStudent.studentCode,
        grade_level: targetStudent.gradeLevel,
        avatar: targetAvatarUrl,
      },
      classroom: {
        id: classroom.id,
        name: classroom.name,
        description: classroom.description,
        teacher_name: classroom.user.name,
        curriculum_type: classroom.curriculumType,
        total_weeks: targetWeeks,
        current_teaching_week: currentTeachingWeek,
        total_classes: totalClasses,
        is_portal_enabled: true,
      },
      attendance_summary: {
        present_count: presentCount,
        late_count: lateCount,
        absent_count: absentCount,
        leave_count: leaveCount,
        total_converted_absent: totalConverted,
        max_allowed_absences: maxAllowedAbsences,
        remaining_absences: remainingAbsences,
        attendance_percent: attendancePercent,
        min_attendance_percent: minAttPercent,
        status: attendanceRiskStatus,
        is_f: isF,
      },
      grades_summary: {
        grade: calc.grade,
        percentage: calc.percentage,
        total_score: calc.totalScore,
        total_score_precise: calc.totalScorePrecise,
        max_score: totalWeightSum,
        raw_assignment: sumAssignRaw,
        max_raw_assignment: maxAssignRaw,
        scaled_assignment: calc.scaledAssign,
        max_scaled_assignment: weightAssign,
        raw_post_test: sumPostTestRaw,
        max_raw_post_test: maxPostTestRaw,
        scaled_post_test: calc.scaledPostTest,
        max_scaled_post_test: weightPostTest,
        midterm_score: calc.midtermScore,
        max_midterm_score: maxMidtermScore,
        scaled_midterm: calc.scaledMidterm,
        max_scaled_midterm: weightMidterm,
        final_score: calc.rawFinalScore,
        exam_status: calc.examStatus,
        max_final_score: maxFinalScore,
        scaled_final: calc.scaledFinal,
        max_scaled_final: weightFinal,
        affective_score: calc.affectiveScore,
        max_affective_score: weightAffective,
        weights: {
          assignment: weightAssign,
          post_test: weightPostTest,
          affective: weightAffective,
          midterm: weightMidterm,
          final: weightFinal,
        },
      },
      weekly_lessons: weeklyLessons,
      attendance_records: attendanceRecords.map((a) => ({
        id: a.id,
        date: a.date.toISOString().split('T')[0],
        status: a.status,
      })),
      all_classrooms: validClassrooms.map((s) => ({
        student_id: s.id,
        classroom_id: s.classroom!.id,
        classroom_name: s.classroom!.name,
        description: s.classroom!.description,
        teacher_name: s.classroom!.user.name,
        grade_level: s.gradeLevel,
        is_portal_enabled: s.classroom!.isPortalEnabled,
      })),
    },
    sessionPayload: {
      code,
      verifiedStudentIds,
    },
  };
}

/**
 * Updates or removes a student's avatar from the Student Portal or an authorized teacher.
 */
export async function updatePortalStudentAvatar(
  params: UpdatePortalAvatarParams
): Promise<UpdatePortalAvatarResult> {
  const { studentCode, removeAvatar, rawAvatarInput, verifiedSession, authUserId } = params;

  const hasValidPortalSession = Boolean(
    verifiedSession && verifiedSession.studentIds && verifiedSession.studentIds.length > 0
  );

  const sessionMatchesCode = Boolean(
    hasValidPortalSession &&
      verifiedSession!.studentCode.trim().toLowerCase() === studentCode.toLowerCase()
  );

  if (!sessionMatchesCode && !authUserId) {
    return {
      success: false,
      status: 403,
      message: 'ไม่ได้รับอนุญาตให้แก้ไขข้อมูลนักเรียน กรุณาเปิดดูข้อมูลผ่านพอร์ทัลก่อนทำรายการ',
    };
  }

  const authorizedStudents = await prisma.student.findMany({
    where: sessionMatchesCode
      ? { id: { in: verifiedSession!.studentIds! }, studentCode }
      : { userId: authUserId!, studentCode },
    select: {
      id: true,
      userId: true,
      avatar: true,
      classroom: {
        select: { isPortalEnabled: true },
      },
    },
  });
  const isTeacherAuthorized = !sessionMatchesCode && Boolean(authUserId) && authorizedStudents.length > 0;

  if (authorizedStudents.length === 0) {
    return {
      success: false,
      status: 403,
      message: 'ไม่ได้รับอนุญาตให้แก้ไขข้อมูลนักเรียน กรุณาเปิดดูข้อมูลผ่านพอร์ทัลก่อนทำรายการ',
    };
  }

  if (
    !isTeacherAuthorized &&
    !authorizedStudents.some((s) => s.classroom?.isPortalEnabled === true)
  ) {
    return {
      success: false,
      status: 403,
      message: 'ครูผู้สอนปิดการเข้าดูชั่วคราว ไม่สามารถแก้ไขรูปโปรไฟล์ได้ในขณะนี้',
    };
  }

  let avatar: string | null = null;
  if (!removeAvatar && rawAvatarInput) {
    const rawAvatar = String(rawAvatarInput).trim();
    const validBase64ImageRegex = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
    if (!validBase64ImageRegex.test(rawAvatar)) {
      return {
        success: false,
        status: 400,
        message: 'รูปแบบรูปภาพไม่ถูกต้อง (รองรับเฉพาะไฟล์รูปภาพ WebP, JPG, PNG แบบ base64 เท่านั้น)',
      };
    }
    if (rawAvatar.length > 256 * 1024) {
      return {
        success: false,
        status: 400,
        message: 'ขนาดรูปภาพใหญ่เกินไป (สูงสุด 250KB)',
      };
    }
    avatar = persistAvatarDataUri(rawAvatar, 'student', { isPrivate: true });
  }

  const authorizedIds = authorizedStudents.map((s) => s.id);
  const oldLocalAvatars = Array.from(
    new Set(authorizedStudents.map((s) => s.avatar).filter((a): a is string => isStoredLocalAvatar(a)))
  );

  await prisma.student.updateMany({
    where: {
      id: { in: authorizedIds },
      studentCode,
    },
    data: { avatar },
  });

  const oldPathsToCheck = oldLocalAvatars.filter((p) => p !== avatar);
  if (oldPathsToCheck.length > 0) {
    const stillReferenced = await prisma.student.findMany({
      where: { avatar: { in: oldPathsToCheck } },
      select: { avatar: true },
    });
    const inUse = new Set(stillReferenced.map((s) => s.avatar));
    for (const oldPath of oldPathsToCheck) {
      if (!inUse.has(oldPath)) {
        removeAvatarFileIfLocal(oldPath);
      }
    }
  }

  const distinctUserIds = Array.from(new Set(authorizedStudents.map((s) => s.userId)));
  for (const uId of distinctUserIds) {
    invalidateCache(userCacheKey(uId, 'students'));
    invalidateCache(userCacheKey(uId, 'grades'));
    invalidateCache(userCacheKey(uId, 'classrooms'));
    invalidateCache(userCacheKey(uId, 'dashboard'));
  }

  const avatarUrl = avatar ? `/api/students/${authorizedIds[0]}/avatar?v=${Date.now()}` : null;

  return {
    success: true,
    status: 200,
    body: {
      message: avatar ? 'อัพเดทรูปโปรไฟล์สำเร็จ' : 'ลบรูปโปรไฟล์สำเร็จ',
      avatar: avatarUrl,
    },
  };
}
