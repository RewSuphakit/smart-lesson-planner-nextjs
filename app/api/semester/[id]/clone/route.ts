import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { CloneSemesterSchema, validateRequestBody } from '@/lib/validation';
import { invalidateCache, userCacheKey } from '@/lib/cache';

/**
 * POST /api/semester/:id/clone
 * 
 * Clones classrooms and their students from this semester to a target semester.
 * 
 * Request body (validated by CloneSemesterSchema):
 *   - target_semester_id: The semester to clone INTO
 *   - include_students: boolean (default true) — also copy student assignments
 *   - include_timetable: boolean (default false) — also copy weekly schedules
 *   - force_overwrite: boolean (default false) — if true, skip duplicate warning when target has classrooms
 */
export const POST = withAuth<{ id: string }>(async (request, user, { params }) => {
  const { id } = await params;
  const sourceSemesterId = Number(id);

  if (isNaN(sourceSemesterId) || sourceSemesterId <= 0) {
    return NextResponse.json({ message: 'Invalid source semester ID' }, { status: 400 });
  }

  // Validate request body with Zod
  const validation = await validateRequestBody(request, CloneSemesterSchema);
  if (!validation.success) {
    return validation.response;
  }

  const {
    target_semester_id: targetSemesterId,
    include_students: includeStudents,
    include_timetable: includeTimetable,
    force_overwrite: forceOverwrite,
  } = validation.data;

  if (sourceSemesterId === targetSemesterId) {
    return NextResponse.json({ message: 'ไม่สามารถคัดลอกไปยังภาคเรียนเดียวกันได้' }, { status: 400 });
  }

  // Verify ownership of both semesters
  const [sourceSemester, targetSemester] = await Promise.all([
    prisma.semester.findFirst({ where: { id: sourceSemesterId, userId: user.id } }),
    prisma.semester.findFirst({ where: { id: targetSemesterId, userId: user.id } }),
  ]);

  if (!sourceSemester) {
    return NextResponse.json({ message: 'ภาคเรียนต้นทางไม่พบ' }, { status: 404 });
  }
  if (!targetSemester) {
    return NextResponse.json({ message: 'ภาคเรียนปลายทางไม่พบ' }, { status: 404 });
  }

  // Run duplicate check, source read, and cloning atomically in a single transaction
  const cloneOutcome = await prisma.$transaction(async (tx) => {
    if (!forceOverwrite) {
      const existingCount = await tx.classroom.count({
        where: { semesterId: targetSemesterId, userId: user.id },
      });

      if (existingCount > 0) {
        return {
          status: 'conflict' as const,
          existingCount,
        };
      }
    }

    const sourceClassrooms = await tx.classroom.findMany({
      where: { semesterId: sourceSemesterId, userId: user.id },
      include: {
        scoreStructures: true,
        gradeCriteria: true,
        ...(includeStudents ? {
          students: {
            select: {
              name: true,
              studentCode: true,
              gradeLevel: true,
              branch: true,
              email: true,
              avatar: true,
            },
          },
        } : {}),
      },
    });

    if (sourceClassrooms.length === 0) {
      return {
        status: 'empty' as const,
      };
    }

    const results = [];

    for (const sourceClassroom of sourceClassrooms) {
      // Create new classroom in target semester
      const newClassroom = await tx.classroom.create({
        data: {
          userId: user.id,
          semesterId: targetSemesterId,
          name: sourceClassroom.name,
          description: sourceClassroom.description,
          lateToAbsentRatio: sourceClassroom.lateToAbsentRatio,
          leaveToAbsentRatio: sourceClassroom.leaveToAbsentRatio,
          absentToFRatio: sourceClassroom.absentToFRatio,
          totalClasses: sourceClassroom.totalClasses,
          minAttendancePercent: sourceClassroom.minAttendancePercent,
          assignmentWeight: sourceClassroom.assignmentWeight,
          postTestWeight: sourceClassroom.postTestWeight,
          affectiveWeight: sourceClassroom.affectiveWeight,
          lateDeductionScore: sourceClassroom.lateDeductionScore,
          absentDeductionScore: sourceClassroom.absentDeductionScore,
          midtermWeight: sourceClassroom.midtermWeight,
          finalWeight: sourceClassroom.finalWeight,
          midtermMaxScore: sourceClassroom.midtermMaxScore,
          finalMaxScore: sourceClassroom.finalMaxScore,
          curriculumType: sourceClassroom.curriculumType,
          totalWeeks: sourceClassroom.totalWeeks,
          isPortalEnabled: sourceClassroom.isPortalEnabled,
          // Note: semesterStartDate intentionally NOT copied — use target semester dates
        },
      });

      // Clone score structures, grade criteria, and students in parallel for this newly created classroom
      const childOps: Promise<unknown>[] = [];

      if (sourceClassroom.scoreStructures && sourceClassroom.scoreStructures.length > 0) {
        childOps.push(
          tx.scoreStructure.createMany({
            data: sourceClassroom.scoreStructures.map(s => ({
              classroomId: newClassroom.id,
              lessonNumber: s.lessonNumber,
              lessonName: s.lessonName,
              maxAssignmentScore: s.maxAssignmentScore,
              maxPostTestScore: s.maxPostTestScore,
              hours: s.hours,
            })),
          })
        );
      }

      if (sourceClassroom.gradeCriteria && sourceClassroom.gradeCriteria.length > 0) {
        childOps.push(
          tx.gradeCriteria.createMany({
            data: sourceClassroom.gradeCriteria.map(g => ({
              classroomId: newClassroom.id,
              grade: g.grade,
              minScore: g.minScore,
            })),
          })
        );
      }

      let studentCount = 0;

      // Clone students if requested
      if (includeStudents && 'students' in sourceClassroom && Array.isArray(sourceClassroom.students)) {
        const students = sourceClassroom.students;
        if (students.length > 0) {
          childOps.push(
            tx.student.createMany({
              data: students.map(s => ({
                userId: user.id,
                classroomId: newClassroom.id,
                name: s.name,
                studentCode: s.studentCode,
                gradeLevel: s.gradeLevel,
                branch: s.branch,
                email: s.email,
                avatar: s.avatar,
                // midtermScore, finalScore, affectiveScore reset to defaults
              })),
            })
          );
          studentCount = students.length;
        }
      }

      if (childOps.length > 0) {
        await Promise.all(childOps);
      }

      results.push({
        source_classroom_id: sourceClassroom.id,
        new_classroom_id: newClassroom.id,
        name: newClassroom.name,
        student_count: studentCount,
      });
    }

    // Clone timetable if requested
    if (includeTimetable) {
      const sourceTimetable = await tx.weeklySchedule.findMany({
        where: { semesterId: sourceSemesterId, userId: user.id },
      });

      if (sourceTimetable.length > 0) {
        // Build a mapping from old classroomId to new classroomId
        const classroomIdMap = new Map<number, number>();
        for (const r of results) {
          classroomIdMap.set(r.source_classroom_id, r.new_classroom_id);
        }

        await tx.weeklySchedule.createMany({
          data: sourceTimetable.map(entry => ({
            userId: user.id,
            semesterId: targetSemesterId,
            timetableName: entry.timetableName,
            dayOfWeek: entry.dayOfWeek,
            startPeriod: entry.startPeriod,
            endPeriod: entry.endPeriod,
            startTime: entry.startTime,
            endTime: entry.endTime,
            subjectCode: entry.subjectCode,
            subjectName: entry.subjectName,
            room: entry.room,
            instructor: entry.instructor,
            groupName: entry.groupName,
            hours: entry.hours,
            entryType: entry.entryType,
            color: entry.color,
            classroomId: entry.classroomId ? (classroomIdMap.get(entry.classroomId) ?? null) : null,
          })),
        });
      }
    }

    return {
      status: 'cloned' as const,
      clonedClassrooms: results,
    };
  }, {
    maxWait: 10000,
    timeout: 30000,
  });

  if (cloneOutcome.status === 'conflict') {
    return NextResponse.json({
      message: `ภาคเรียน "${targetSemester.name}" มี ${cloneOutcome.existingCount} ห้องเรียนอยู่แล้ว การคัดลอกจะเพิ่มห้องเรียนซ้ำ ต้องการดำเนินการต่อหรือไม่?`,
      requires_confirmation: true,
      existing_classrooms: cloneOutcome.existingCount,
      target_semester_name: targetSemester.name,
    }, { status: 409 });
  }

  if (cloneOutcome.status === 'empty') {
    return NextResponse.json({ message: 'ไม่มีห้องเรียนในภาคเรียนต้นทาง' }, { status: 400 });
  }

  const clonedClassrooms = cloneOutcome.clonedClassrooms;

  invalidateCache(userCacheKey(user.id, 'semester'));
  invalidateCache(userCacheKey(user.id, 'semesters'));
  invalidateCache(userCacheKey(user.id, 'classrooms'));
  invalidateCache(userCacheKey(user.id, 'students'));
  invalidateCache(userCacheKey(user.id, 'timetable'));
  invalidateCache(userCacheKey(user.id, 'dashboard'));
  invalidateCache(userCacheKey(user.id, 'schedules'));

  return NextResponse.json({
    data: {
      source_semester: {
        id: sourceSemester.id,
        name: sourceSemester.name,
      },
      target_semester: {
        id: targetSemester.id,
        name: targetSemester.name,
      },
      cloned_classrooms: clonedClassrooms,
      total_classrooms: clonedClassrooms.length,
      total_students: clonedClassrooms.reduce((sum, c) => sum + c.student_count, 0),
    },
    message: `คัดลอก ${clonedClassrooms.length} ห้องเรียนไปยัง "${targetSemester.name}" สำเร็จ`,
  }, { status: 201 });
}, 'Failed to clone semester');
