import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/apiHandler';
import { normalizeAttendanceDate } from '@/lib/formatters';
import { validateRequestBody, UpsertDayNoteSchema } from '@/lib/validation';
import {
  getClassroomDayNotes,
  upsertClassroomDayNote,
  deleteClassroomDayNote,
  DayNoteScope,
} from '@/lib/attendanceDayNoteService';

export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroom_id');
  const date = searchParams.get('date');
  const startDate = searchParams.get('start_date');
  const endDate = searchParams.get('end_date');

  if (!classroomId) {
    return NextResponse.json({ message: 'classroom_id is required' }, { status: 400 });
  }

  try {
    if (date) normalizeAttendanceDate(date);
    if (startDate) normalizeAttendanceDate(startDate);
    if (endDate) normalizeAttendanceDate(endDate);
  } catch {
    return NextResponse.json({ message: 'Invalid date format' }, { status: 400 });
  }

  const effectiveStart = date || startDate || undefined;
  const effectiveEnd = date || endDate || undefined;

  const notes = await getClassroomDayNotes(user.id, classroomId, effectiveStart, effectiveEnd);
  if (!notes) {
    return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
  }

  return NextResponse.json({ data: notes });
}, 'Failed to get attendance day notes');

export const POST = withAuth(async (request, user) => {
  const validation = await validateRequestBody(request, UpsertDayNoteSchema);
  if (!validation.success) {
    return validation.response;
  }

  try {
    normalizeAttendanceDate(validation.data.date);
  } catch {
    return NextResponse.json({ message: 'Invalid date format' }, { status: 400 });
  }

  const result = await upsertClassroomDayNote(user.id, validation.data);
  if (!result.success) {
    return NextResponse.json({ message: result.message }, { status: result.status });
  }

  return NextResponse.json({ data: result.data, message: 'Day note saved' });
}, 'Failed to save attendance day note');

export const DELETE = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const classroomId = searchParams.get('classroom_id');
  const date = searchParams.get('date');
  const scopeParam = searchParams.get('scope');

  if (id) {
    const numericId = Number(id);
    if (isNaN(numericId) || numericId <= 0) {
      return NextResponse.json({ message: 'Invalid day note ID' }, { status: 400 });
    }
    const result = await deleteClassroomDayNote(user.id, { id: numericId });
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json({ message: 'Day note deleted' });
  }

  const numericClassroomId = Number(classroomId);
  if (!classroomId || isNaN(numericClassroomId) || numericClassroomId <= 0) {
    return NextResponse.json({ message: 'Invalid classroom_id' }, { status: 400 });
  }

  if (!date) {
    return NextResponse.json({ message: 'date is required when deleting by classroom_id' }, { status: 400 });
  }

  try {
    normalizeAttendanceDate(date);
  } catch {
    return NextResponse.json({ message: 'Invalid date format' }, { status: 400 });
  }

  const scope: DayNoteScope | undefined =
    scopeParam === 'classroom' || scopeParam === 'semester' ? scopeParam : undefined;

  const result = await deleteClassroomDayNote(user.id, {
    classroomId: numericClassroomId,
    date,
    scope,
  });

  if (!result.success) {
    return NextResponse.json({ message: result.message }, { status: result.status });
  }

  return NextResponse.json({ message: 'Day note deleted' });
}, 'Failed to delete attendance day note');
