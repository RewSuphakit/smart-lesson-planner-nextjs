import { NextResponse } from 'next/server';
import { ScheduleStatus } from '@prisma/client';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { parseTimeToUtc } from '@/lib/constants';
import { getWeekNumberForDate, getSemesterEndDate, resolveTargetWeeks, getActiveSemesterId } from '@/lib/semester';
import { getOrSetCache, invalidateCache, userCacheKey } from '@/lib/cache';

function isFlagpoleOrHomeroom(ws: { startPeriod?: number; entryType?: string; subjectName?: string | null; subjectCode?: string | null }) {
  if (ws.startPeriod === 0) return true;
  if (ws.entryType === 'homeroom') return true;
  const name = `${ws.subjectName || ''} ${ws.subjectCode || ''}`.toLowerCase();
  if (name.includes('เสาธง') || name.includes('โฮมรูม') || name.includes('เข้าแถว')) return true;
  return false;
}

export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get('start');
  const endDate = searchParams.get('end');

  if (!startDate || !endDate) {
    return NextResponse.json({ message: 'Start and end dates required' }, { status: 400 });
  }

  const start = new Date(startDate);
  const end = new Date(endDate);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return NextResponse.json({ message: 'Invalid start or end date format' }, { status: 400 });
  }

  if (start > end) {
    return NextResponse.json({ message: 'Start date cannot be after end date' }, { status: 400 });
  }

  // Guard against unbounded loop DoS: cap date range to maximum 366 days
  const diffMs = Math.abs(end.getTime() - start.getTime());
  const diffDays = diffMs / (1000 * 60 * 60 * 24);
  if (diffDays > 366) {
    return NextResponse.json({ message: 'Date range cannot exceed 366 days' }, { status: 400 });
  }

  // Normalize boundaries in UTC
  const startUtc = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 0, 0, 0));
  const endUtc = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate(), 23, 59, 59, 999));

  // Scope weekly slots to the active semester (same rule as dashboard); cached lookup
  const activeSemesterId = await getActiveSemesterId(user.id);
  const cacheKey = userCacheKey(user.id, 'schedules', `${activeSemesterId ?? 'none'}:${startDate}:${endDate}`);

  const payload = await getOrSetCache(cacheKey, 45, async () => {
    // Parallel fetch: classrooms, weekly schedules, and concrete schedules in single round-trip
    const [classrooms, weeklySchedules, concreteSchedules] = await Promise.all([
      prisma.classroom.findMany({
        where: { userId: user.id, ...(activeSemesterId ? { semesterId: activeSemesterId } : {}) },
        select: {
          id: true,
          name: true,
          semesterStartDate: true,
          totalWeeks: true,
          curriculumType: true,
        },
      }),
      prisma.weeklySchedule.findMany({
        where: { userId: user.id, ...(activeSemesterId ? { semesterId: activeSemesterId } : {}) },
      }),
      prisma.schedule.findMany({
        where: {
          userId: user.id,
          scheduledDate: { gte: startUtc, lte: endUtc },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
      }),
    ]);

    let minSemesterStart: Date | null = null;
    let maxSemesterEnd: Date | null = null;
    let maxTotalWeeks = 18;

    const classroomById = new Map<number, (typeof classrooms)[0]>();
    const roomBoundsById = new Map<number, { start: Date | null; end: Date | null; weeks: number }>();

    for (const c of classrooms) {
      classroomById.set(c.id, c);
      if (c.semesterStartDate) {
        const sDate = new Date(c.semesterStartDate);
        const cWeeks = resolveTargetWeeks(c);
        const eDate = getSemesterEndDate(sDate, cWeeks);
        if (!minSemesterStart || sDate < minSemesterStart) minSemesterStart = sDate;
        if (!maxSemesterEnd || eDate > maxSemesterEnd) maxSemesterEnd = eDate;
        if (cWeeks > maxTotalWeeks) maxTotalWeeks = cWeeks;
      }
    }

    for (const c of classrooms) {
      const sDate = c.semesterStartDate ? new Date(c.semesterStartDate) : minSemesterStart;
      const cWeeks = resolveTargetWeeks(c);
      const eDate = sDate ? getSemesterEndDate(sDate, cWeeks) : maxSemesterEnd;
      roomBoundsById.set(c.id, { start: sDate, end: eDate, weeks: cWeeks });
    }

    // Sort classrooms by name length descending so longer/more specific names match first (prevents "ปวช.1" matching before "ปวช.1/2")
    const sortedClassrooms = [...classrooms].sort((a, b) => b.name.length - a.name.length);

    // Pre-index concrete schedules by dateStr with pre-computed startMs/endMs
    const concreteRangesByDate = new Map<string, Array<{ startMs: number; endMs: number }>>();
    const mappedConcrete = concreteSchedules.map(s => {
      const matchedRoom = sortedClassrooms.find(c => s.notes?.includes(c.name) || s.title?.includes(c.name));
      const roomStart = matchedRoom?.semesterStartDate ? new Date(matchedRoom.semesterStartDate) : minSemesterStart;
      const roomWeeks = matchedRoom ? resolveTargetWeeks(matchedRoom) : maxTotalWeeks;

      let weekNumber: number | null = null;
      if (roomStart) {
        weekNumber = getWeekNumberForDate(s.scheduledDate, roomStart, roomWeeks);
      }
      const isFinalWeek = weekNumber !== null && weekNumber === roomWeeks;

      const dateStr = s.scheduledDate.toISOString().split('T')[0];
      let dateRanges = concreteRangesByDate.get(dateStr);
      if (!dateRanges) {
        dateRanges = [];
        concreteRangesByDate.set(dateStr, dateRanges);
      }
      dateRanges.push({ startMs: s.startTime.getTime(), endMs: s.endTime.getTime() });

      return {
        id: s.id,
        lesson_title: s.title,
        subject: s.subject,
        scheduled_date: s.scheduledDate.toISOString(),
        start_time: s.startTime.toISOString().split('T')[1],
        end_time: s.endTime.toISOString().split('T')[1],
        notes: s.notes,
        status: s.status,
        week_number: weekNumber,
        is_final_week: isFinalWeek,
        total_weeks: roomWeeks,
        classroom_name: matchedRoom?.name || null,
      };
    });

    // Pre-group non-homeroom weekly schedules by dayOfWeek (0..6) and pre-compute ms/strings once
    const DEFAULT_SLOT_START_STR = '08:30:00.000Z';
    const DEFAULT_SLOT_END_STR = '10:30:00.000Z';
    const DEFAULT_SLOT_START_MS = new Date(`1970-01-01T${DEFAULT_SLOT_START_STR}`).getTime();
    const DEFAULT_SLOT_END_MS = new Date(`1970-01-01T${DEFAULT_SLOT_END_STR}`).getTime();

    interface IndexedSlot {
      slot: (typeof weeklySchedules)[0];
      startStr: string;
      endStr: string;
      startMs: number;
      endMs: number;
      matchedRoom: (typeof classrooms)[0] | undefined;
      roomStart: Date | null;
      roomEnd: Date | null;
      roomWeeks: number;
    }

    const slotsByDay = new Map<number, IndexedSlot[]>();
    for (const slot of weeklySchedules) {
      if (isFlagpoleOrHomeroom(slot)) continue;
      const matchedRoom = slot.classroomId ? classroomById.get(slot.classroomId) : undefined;
      const bounds = slot.classroomId ? roomBoundsById.get(slot.classroomId) : undefined;
      const indexed: IndexedSlot = {
        slot,
        startStr: slot.startTime ? slot.startTime.toISOString().split('T')[1] : DEFAULT_SLOT_START_STR,
        endStr: slot.endTime ? slot.endTime.toISOString().split('T')[1] : DEFAULT_SLOT_END_STR,
        startMs: slot.startTime ? slot.startTime.getTime() : DEFAULT_SLOT_START_MS,
        endMs: slot.endTime ? slot.endTime.getTime() : DEFAULT_SLOT_END_MS,
        matchedRoom,
        roomStart: bounds?.start ?? minSemesterStart,
        roomEnd: bounds?.end ?? maxSemesterEnd,
        roomWeeks: bounds?.weeks ?? maxTotalWeeks,
      };
      let dayList = slotsByDay.get(slot.dayOfWeek);
      if (!dayList) {
        dayList = [];
        slotsByDay.set(slot.dayOfWeek, dayList);
      }
      dayList.push(indexed);
    }

    interface VirtualSchedule {
      id: string;
      lesson_title: string;
      subject: string;
      scheduled_date: string;
      start_time: string;
      end_time: string;
      notes: string;
      status: string;
      week_number?: number | null;
      is_final_week?: boolean;
      total_weeks?: number;
      classroom_name?: string | null;
    }
    const resultSchedules: VirtualSchedule[] = [];
    const current = new Date(startUtc);

    while (current <= endUtc) {
      const dateStr = current.toISOString().split('T')[0];
      const currentDateObj = new Date(dateStr);
      const jsDay = current.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
      const dbDay = jsDay === 0 ? 6 : jsDay - 1; // 0 = Mon, ..., 6 = Sun

      const dayWeeklySlots = slotsByDay.get(dbDay) || [];
      const dayConcreteRanges = concreteRangesByDate.get(dateStr) || [];

      for (const item of dayWeeklySlots) {
        const { slot, startStr, endStr, startMs, endMs, matchedRoom, roomStart, roomEnd, roomWeeks } = item;

        // Skip virtual slots if the date is outside the classroom's semester bounds
        if (roomStart && currentDateObj < roomStart) continue;
        if (roomEnd && currentDateObj > roomEnd) continue;

        const weekNumber = roomStart ? getWeekNumberForDate(currentDateObj, roomStart, roomWeeks) : null;
        const isFinalWeek = weekNumber !== null && weekNumber === roomWeeks;

        const overlapping = dayConcreteRanges.some(c => c.startMs < endMs && c.endMs > startMs);

        if (!overlapping) {
          resultSchedules.push({
            id: `virtual_${slot.id}_${dateStr}`,
            lesson_title: slot.subjectName || slot.subjectCode || 'วิชาทั่วไป',
            subject: slot.subjectName || slot.subjectCode || 'วิชาทั่วไป',
            scheduled_date: `${dateStr}T12:00:00.000Z`, // Middle of the day for calendar parsing
            start_time: startStr,
            end_time: endStr,
            notes: `ตารางเรียนประจำสัปดาห์ (ห้อง: ${slot.room || matchedRoom?.name || '-'})`,
            status: 'scheduled',
            week_number: weekNumber,
            is_final_week: isFinalWeek,
            total_weeks: roomWeeks,
            classroom_name: matchedRoom?.name || null,
          });
        }
      }

      current.setUTCDate(current.getUTCDate() + 1);
    }

    // Combined virtual and concrete schedules, sorted by date & time
    const data = [...resultSchedules, ...mappedConcrete];
    data.sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date));

    return {
      data,
      meta: {
        min_semester_start: minSemesterStart ? minSemesterStart.toISOString().split('T')[0] : null,
        max_semester_end: maxSemesterEnd ? maxSemesterEnd.toISOString().split('T')[0] : null,
        max_total_weeks: maxTotalWeeks,
      },
    };
  });

  return NextResponse.json(payload);
}, 'Failed to get schedules');

export const POST = withAuth(async (request, user) => {
  const body = await request.json();

  if (body.action === 'generate') {
    // Fetch classrooms, weekly schedules (with classroomId, excluding homeroom/flagpole)
    const classrooms = await prisma.classroom.findMany({ where: { userId: user.id } });
    const rawWeeklySchedules = await prisma.weeklySchedule.findMany({
      where: { userId: user.id, classroomId: { not: null } },
    });
    const weeklySchedules = rawWeeklySchedules.filter(ws => !isFlagpoleOrHomeroom(ws));

    if (weeklySchedules.length === 0) {
      return NextResponse.json({
        message: 'ไม่พบคาบเรียนวิชาการที่เชื่อมกับห้องเรียน กรุณาไปตั้งค่าที่เมนู "ตารางเรียน" → คลิกที่คาบวิชา → เลือกห้องเรียน (คาบกิจกรรมหน้าเสาธง/โฮมรูมไม่นับเป็นคาบสอน)',
      }, { status: 400 });
    }

    // Default start date to earliest semesterStartDate among classrooms, or provided date
    const earliestStart = classrooms.reduce<Date | null>((earliest, c) => {
      if (!c.semesterStartDate) return earliest;
      const d = new Date(c.semesterStartDate);
      return !earliest || d < earliest ? d : earliest;
    }, null);

    const startDateStr = body.start_date || (earliestStart ? earliestStart.toISOString().split('T')[0] : null);
    if (!startDateStr) {
      return NextResponse.json({ message: 'กรุณาระบุวันเริ่มต้นภาคเรียน' }, { status: 400 });
    }

    const startDate = new Date(startDateStr);
    if (isNaN(startDate.getTime())) {
      return NextResponse.json({ message: 'รูปแบบวันเริ่มต้นภาคเรียนไม่ถูกต้อง' }, { status: 400 });
    }

    // Track how many schedules generated per classroom
    const classroomCounts: Record<number, number> = {};
    for (const room of classrooms) {
      classroomCounts[room.id] = 0;
    }

    interface ScheduleInput {
      userId: number;
      title: string;
      subject: string;
      scheduledDate: Date;
      startTime: Date;
      endTime: Date;
      notes: string;
      status: ScheduleStatus;
    }
    const schedulesToCreate: ScheduleInput[] = [];
    const currentDate = new Date(startDate);
    const maxDays = 365;
    let daysProcessed = 0;

    // Get unique classroomIds from timetable
    const linkedClassroomIds = [...new Set(weeklySchedules.map(ws => ws.classroomId!))];
    const linkedClassrooms = classrooms.filter(c => linkedClassroomIds.includes(c.id));

    while (daysProcessed < maxDays) {
      const allDone = linkedClassrooms.every(room => classroomCounts[room.id] >= room.totalClasses);
      if (allDone) break;

      const jsDay = currentDate.getUTCDay();
      const dbDay = jsDay === 0 ? 6 : jsDay - 1; // Convert: Sun=6, Mon=0, etc.

      const daySlots = weeklySchedules.filter(ws => ws.dayOfWeek === dbDay);

      for (const slot of daySlots) {
        const room = classrooms.find(c => c.id === slot.classroomId);
        if (!room) continue;

        if (classroomCounts[room.id] >= room.totalClasses) continue;

        const title = slot.subjectName || slot.subjectCode || 'วิชาทั่วไป';
        const subject = slot.subjectName || slot.subjectCode || 'วิชาทั่วไป';

        schedulesToCreate.push({
          userId: user.id,
          title,
          subject,
          scheduledDate: new Date(currentDate),
          startTime: slot.startTime ? new Date(slot.startTime) : new Date(`1970-01-01T08:30:00.000Z`),
          endTime: slot.endTime ? new Date(slot.endTime) : new Date(`1970-01-01T10:30:00.000Z`),
          notes: `สร้างอัตโนมัติ: ${slot.subjectCode || ''} ${slot.subjectName || ''} — ${room.name}`,
          status: 'scheduled'
        });

        classroomCounts[room.id]++;
      }

      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
      daysProcessed++;
    }

    const firstDate = schedulesToCreate.length > 0 ? schedulesToCreate[0].scheduledDate : startDate;
    const lastDate = schedulesToCreate.length > 0 ? schedulesToCreate[schedulesToCreate.length - 1].scheduledDate : currentDate;

    // Execute delete existing and create new atomically in a transaction to prevent data loss.
    // Scoped strictly to the target generated date range to protect historical data in previous semesters.
    await prisma.$transaction([
      prisma.schedule.deleteMany({
        where: {
          userId: user.id,
          scheduledDate: {
            gte: firstDate,
            lte: lastDate,
          },
          OR: [
            { notes: { startsWith: 'สร้างอัตโนมัติ:' } },
            { title: { contains: 'เสาธง' } },
            { subject: { contains: 'เสาธง' } },
            { title: { contains: 'เข้าแถว' } },
            { subject: { contains: 'เข้าแถว' } },
          ],
        },
      }),
      ...(schedulesToCreate.length > 0
        ? [prisma.schedule.createMany({ data: schedulesToCreate })]
        : []),
    ]);

    invalidateCache(userCacheKey(user.id, 'dashboard'));
    invalidateCache(userCacheKey(user.id, 'schedules'));

    const summary = classrooms.map(room => ({
      classroom_name: room.name,
      total_classes_defined: room.totalClasses,
      generated_schedules: classroomCounts[room.id] || 0
    })).filter(s => s.generated_schedules > 0);

    return NextResponse.json({
      message: `สร้างตารางสอนล่วงหน้าสำเร็จ ${schedulesToCreate.length} รายการ (ครอบคลุมถึงสัปดาห์สุดท้าย)`,
      summary
    }, { status: 201 });
  }

  if (!body.title || !body.subject || !body.scheduled_date || !body.start_time || !body.end_time) {
    return NextResponse.json(
      { message: 'Missing required fields (title, subject, scheduled_date, start_time, end_time)' },
      { status: 400 }
    );
  }

  const scheduledDate = new Date(body.scheduled_date);
  if (isNaN(scheduledDate.getTime())) {
    return NextResponse.json({ message: 'Invalid scheduled_date format' }, { status: 400 });
  }

  const startTime = parseTimeToUtc(body.start_time);
  const endTime = parseTimeToUtc(body.end_time);
  if (!startTime || !endTime) {
    return NextResponse.json({ message: 'Invalid start_time or end_time format (expected HH:mm)' }, { status: 400 });
  }

  const validStatuses = ['scheduled', 'completed', 'cancelled'];
  const status = body.status && validStatuses.includes(body.status) ? (body.status as ScheduleStatus) : ScheduleStatus.scheduled;

  const schedule = await prisma.schedule.create({
    data: {
      userId: user.id,
      title: String(body.title).trim(),
      subject: String(body.subject).trim(),
      scheduledDate,
      startTime,
      endTime,
      notes: body.notes ? String(body.notes).trim() : null,
      status,
    },
  });

  invalidateCache(userCacheKey(user.id, 'dashboard'));

  return NextResponse.json({ data: schedule }, { status: 201 });
}, 'Failed to create schedule');
