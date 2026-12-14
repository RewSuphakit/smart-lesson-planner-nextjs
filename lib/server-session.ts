import { cache } from 'react';
import { cookies } from 'next/headers';
import prisma, { withDbRetry } from '@/lib/prisma';
import { verifyToken, maskEmail } from '@/lib/auth';
import { getOrSetCache, userCacheKey } from '@/lib/cache';
import { fetchDashboardData, getEmptyDashboardData, type DashboardData } from '@/lib/dashboard';
import { getActiveSemesterId } from '@/lib/semester';
import { formatClassroomResponse, type FormattedClassroom } from '@/lib/formatters';
import { listStudents } from '@/lib/studentService';
import type { User } from '@/context/AuthContext';
import type { Semester } from '@/services/semester';

export interface ServerTimetableEntry {
  id: number;
  day_of_week: number;
  start_period: number;
  end_period: number;
  start_time: string | null;
  end_time: string | null;
  subject_code: string | null;
  subject_name: string | null;
  room: string | null;
  instructor: string | null;
  group_name: string | null;
  hours: number;
  entry_type: string;
  color: string | null;
  classroom_id: number | null;
}

export interface ServerTimetableSummaryItem {
  subject_code: string;
  subject_name: string | null;
  total_hours: number;
}

export interface ServerTimetablePayload {
  semesterId: number | null;
  entries: ServerTimetableEntry[];
  summary: ServerTimetableSummaryItem[];
}

export interface ServerSessionResult {
  user: User | null;
  semesters?: Semester[];
}

async function fetchUserSemestersForSSR(userId: number): Promise<Semester[]> {
  const cacheKey = userCacheKey(userId, 'semesters', 'all', 'false');

  const raw = await getOrSetCache(cacheKey, 60, async () => {
    const semesters = await withDbRetry(() =>
      prisma.semester.findMany({
        where: { userId },
        include: {
          classrooms: {
            select: { id: true, curriculumType: true },
          },
          _count: {
            select: { classrooms: true, weeklySchedules: true },
          },
        },
        orderBy: [{ academicYear: 'desc' }, { termNumber: 'asc' }],
      })
    );

    return semesters.map((s) => {
      const pvchCount = s.classrooms.filter((c) => c.curriculumType === 'pvch').length;
      const pvsCount = s.classrooms.filter((c) => c.curriculumType === 'pvs').length;
      const customCount = s.classrooms.filter((c) => c.curriculumType === 'custom').length;

      return {
        id: s.id,
        name: s.name,
        term_number: s.termNumber,
        academic_year: s.academicYear,
        start_date: s.startDate ? s.startDate.toISOString().split('T')[0] : null,
        end_date: s.endDate ? s.endDate.toISOString().split('T')[0] : null,
        is_active: s.isActive,
        curriculum_type: s.curriculumType,
        total_weeks: s.totalWeeks,
        classroom_count: s._count.classrooms,
        pvch_count: pvchCount,
        pvs_count: pvsCount,
        custom_count: customCount,
        timetable_count: s._count.weeklySchedules,
        created_at: s.createdAt.toISOString(),
        updated_at: s.updatedAt.toISOString(),
      };
    });
  });

  // Normalize created_at / updated_at in case cache entry was populated by Route Handler with Date objects
  return raw.map((sem) => ({
    ...sem,
    curriculum_type: sem.curriculum_type as Semester['curriculum_type'],
    created_at:
      (sem.created_at as unknown) instanceof Date
        ? (sem.created_at as unknown as Date).toISOString()
        : sem.created_at,
    updated_at:
      (sem.updated_at as unknown) instanceof Date
        ? (sem.updated_at as unknown as Date).toISOString()
        : sem.updated_at,
  }));
}

/**
 * Request-deduplicated server session & semester resolver for SSR hydration.
 * Eliminates the client-side `/api/auth/profile` + `/api/semester` waterfall on initial load.
 */
export const getServerSession = cache(async (): Promise<ServerSessionResult> => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('token')?.value;
    if (!token) {
      return { user: null };
    }

    let authUser: { id: number; role: string };
    try {
      authUser = verifyToken(token);
    } catch {
      return { user: null };
    }

    const userId = Number(authUser.id);
    if (!userId || Number.isNaN(userId)) {
      return { user: null };
    }

    const [safeUser, semesters] = await Promise.all([
      getOrSetCache<User | null>(
        userCacheKey(userId, 'profile'),
        60,
        async () => {
          const dbUser = await withDbRetry(() =>
            prisma.user.findUnique({
              where: { id: userId },
              select: {
                id: true,
                email: true,
                name: true,
                role: true,
                avatar: true,
                emailVerified: true,
                createdAt: true,
                password: true,
                googleId: true,
              },
            })
          );
          if (!dbUser) return null;
          return {
            id: dbUser.id,
            email: dbUser.emailVerified ? maskEmail(dbUser.email) : dbUser.email,
            name: dbUser.name,
            role: dbUser.role,
            avatar: dbUser.avatar,
            emailVerified: dbUser.emailVerified,
            createdAt: dbUser.createdAt.toISOString(),
            hasPassword: Boolean(dbUser.password),
            isGoogleUser: Boolean(dbUser.googleId),
          };
        }
      ),
      fetchUserSemestersForSSR(userId).catch(() => undefined),
    ]);

    if (!safeUser) {
      return { user: null };
    }

    return {
      user: safeUser,
      semesters,
    };
  } catch {
    return { user: null };
  }
});

/**
 * Server-side Dashboard data prefetcher sharing the same 30s memory cache as `/api/dashboard`.
 */
export async function getServerDashboardData(userId: number): Promise<DashboardData> {
  try {
    const activeSemesterId = await getActiveSemesterId(userId);
    return await getOrSetCache(
      userCacheKey(userId, 'dashboard', String(activeSemesterId ?? 'none')),
      30,
      () => fetchDashboardData(userId)
    );
  } catch (error) {
    console.error('SSR Dashboard prefetch error:', error);
    return getEmptyDashboardData();
  }
}

/**
 * Server-side Classrooms prefetcher sharing the same 60s memory cache as `/api/classrooms`.
 * Pre-populates classroom lists for SSR pages to eliminate client-side LCP delay.
 */
export async function getServerClassrooms(
  userId: number,
  targetSemesterId?: number | null,
  allSemesters = false
): Promise<FormattedClassroom[]> {
  try {
    let resolvedSemesterId: number | null = targetSemesterId ?? null;
    if (!allSemesters && resolvedSemesterId === null) {
      resolvedSemesterId = await getActiveSemesterId(userId);
    }

    const cacheKey = userCacheKey(
      userId,
      'classrooms',
      allSemesters ? 'all' : String(resolvedSemesterId ?? 'none')
    );

    return await getOrSetCache(cacheKey, 60, async () => {
      const where: Record<string, unknown> = { userId };
      if (!allSemesters && resolvedSemesterId) {
        where.semesterId = resolvedSemesterId;
      }

      const classrooms = await withDbRetry(() =>
        prisma.classroom.findMany({
          where,
          include: {
            _count: { select: { students: true } },
            semester: { select: { id: true, name: true, termNumber: true, academicYear: true, startDate: true } },
          },
          orderBy: { createdAt: 'desc' },
        })
      );

      return classrooms.map((classroom) => formatClassroomResponse(classroom));
    });
  } catch (error) {
    console.error('SSR Classrooms prefetch error:', error);
    return [];
  }
}

/**
 * Server-side Weekly Timetable prefetcher sharing the same 60s memory cache as `/api/timetable`.
 */
export async function getServerTimetable(
  userId: number,
  targetSemesterId?: number | null
): Promise<ServerTimetablePayload> {
  try {
    let resolvedSemesterId: number | null = targetSemesterId ?? null;
    if (resolvedSemesterId === null) {
      resolvedSemesterId = await getActiveSemesterId(userId);
    }

    const cacheKey = userCacheKey(
      userId,
      'timetable',
      String(resolvedSemesterId ?? 'none')
    );

    const data = await getOrSetCache(cacheKey, 60, async () => {
      const where: Record<string, unknown> = { userId };
      if (resolvedSemesterId) {
        where.semesterId = resolvedSemesterId;
      }

      const entries = await withDbRetry(() =>
        prisma.weeklySchedule.findMany({
          where,
          orderBy: [{ dayOfWeek: 'asc' }, { startPeriod: 'asc' }],
        })
      );

      const mappedEntries: ServerTimetableEntry[] = entries.map((e) => {
        const hours = e.startPeriod === 0 ? 0 : (e.endPeriod - e.startPeriod + 1);
        return {
          id: e.id,
          day_of_week: e.dayOfWeek,
          start_period: e.startPeriod,
          end_period: e.endPeriod,
          start_time: e.startTime ? e.startTime.toISOString().split('T')[1].slice(0, 5) : null,
          end_time: e.endTime ? e.endTime.toISOString().split('T')[1].slice(0, 5) : null,
          subject_code: e.subjectCode,
          subject_name: e.subjectName,
          room: e.room,
          instructor: e.instructor,
          group_name: e.groupName,
          hours,
          entry_type: e.entryType,
          color: e.color,
          classroom_id: e.classroomId,
        };
      });

      const summaryMap = new Map<string, ServerTimetableSummaryItem>();
      mappedEntries.forEach((e) => {
        if (!e.subject_code) return;
        const existing = summaryMap.get(e.subject_code);
        if (!existing) {
          summaryMap.set(e.subject_code, {
            subject_code: e.subject_code,
            subject_name: e.subject_name,
            total_hours: e.hours,
          });
        } else {
          existing.total_hours += e.hours;
        }
      });

      return {
        entries: mappedEntries,
        summary: Array.from(summaryMap.values()),
      };
    });

    return {
      semesterId: resolvedSemesterId,
      entries: data.entries,
      summary: data.summary,
    };
  } catch (error) {
    console.error('SSR Timetable prefetch error:', error);
    return { semesterId: null, entries: [], summary: [] };
  }
}

/**
 * Server-side paginated students prefetcher sharing the 45s `students:page` cache.
 */
export async function getServerStudentsPage(userId: number) {
  try {
    return await listStudents({
      userId,
      page: 1,
      limit: 25,
      includeAvatar: true,
    });
  } catch (error) {
    console.error('SSR Students prefetch error:', error);
    return null;
  }
}


