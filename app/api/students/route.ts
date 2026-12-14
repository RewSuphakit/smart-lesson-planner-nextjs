import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/apiHandler';
import {
  CreateStudentSchema,
  BulkCreateStudentSchema,
  BulkUpdateStudentMetaSchema,
  UpdateStudentExamScoresSchema,
  validateData,
} from '@/lib/validation';
import {
  listStudents,
  bulkCreateStudents,
  createSingleStudent,
  bulkUpdateStudentMeta,
  bulkUpdateStudentExams,
  deleteStudents,
} from '@/lib/studentService';

export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomIdParam = searchParams.get('classroom_id');

  let classroomId: number | undefined;
  if (classroomIdParam) {
    const numericClassroomId = Number(classroomIdParam);
    if (!Number.isInteger(numericClassroomId) || numericClassroomId <= 0) {
      return NextResponse.json({ message: 'Invalid classroom_id' }, { status: 400 });
    }
    classroomId = numericClassroomId;
  }

  const pageStr = searchParams.get('page');
  const limitStr = searchParams.get('limit');
  const hasPagination = Boolean(pageStr || limitStr);

  const payload = await listStudents({
    userId: user.id,
    classroomId,
    branch: searchParams.get('branch'),
    gradeLevel: searchParams.get('grade_level'),
    search: searchParams.get('search')?.trim() || null,
    page: hasPagination ? Math.max(1, parseInt(pageStr || '1') || 1) : undefined,
    limit: hasPagination ? Math.min(100, Math.max(1, parseInt(limitStr || '25') || 25)) : undefined,
    includeAvatar: searchParams.get('include_avatar') === 'true',
    bypassCache: searchParams.get('fresh') === '1',
  });

  return NextResponse.json(payload);
}, 'Failed to get students');

export const POST = withAuth(async (request, user) => {
  const body = await request.json().catch(() => null);

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ message: 'Invalid JSON request payload' }, { status: 400 });
  }

  // Bulk create
  if (Array.isArray(body.students)) {
    const validation = validateData(body, BulkCreateStudentSchema);
    if (!validation.success) {
      return validation.response;
    }

    const result = await bulkCreateStudents(user.id, validation.data.students);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json({ message: result.data.message }, { status: 201 });
  }

  // Single create
  const validation = validateData(body, CreateStudentSchema);
  if (!validation.success) {
    return validation.response;
  }

  const result = await createSingleStudent(user.id, validation.data);
  if (!result.success) {
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
  return NextResponse.json({ data: result.data }, { status: 201 });
}, 'Failed to create student');

export const PATCH = withAuth(async (request, user) => {
  const body = await request.json();

  // Bulk update classroom, grade_level (section/room), and/or branch
  if (
    Array.isArray(body.student_ids) &&
    (body.classroom_id !== undefined || body.grade_level !== undefined || body.branch !== undefined)
  ) {
    const metaValidation = validateData(body, BulkUpdateStudentMetaSchema);
    if (!metaValidation.success) {
      return metaValidation.response;
    }

    const result = await bulkUpdateStudentMeta(user.id, metaValidation.data);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  // Bulk update exams
  if (Array.isArray(body.scores)) {
    const examValidation = validateData(body, UpdateStudentExamScoresSchema);
    if (!examValidation.success) {
      return examValidation.response;
    }

    const result = await bulkUpdateStudentExams(user.id, examValidation.data.scores);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  return NextResponse.json({ message: 'Invalid request' }, { status: 400 });
}, 'Failed to update students');

export const DELETE = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroom_id');
  const idsParam = searchParams.get('ids');
  const all = searchParams.get('all');

  if (all === 'true') {
    const result = await deleteStudents(user.id, { mode: 'all' });
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  if (idsParam) {
    const ids = idsParam.split(',').map(Number).filter((id) => !isNaN(id) && id > 0);
    if (ids.length === 0) {
      return NextResponse.json({ message: 'กรุณาระบุรหัสนักเรียนที่ต้องการลบ' }, { status: 400 });
    }
    const result = await deleteStudents(user.id, { mode: 'ids', ids });
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  if (classroomId) {
    const cid = Number(classroomId);
    if (isNaN(cid) || cid <= 0) {
      return NextResponse.json({ message: 'รหัสห้องเรียนไม่ถูกต้อง' }, { status: 400 });
    }
    const result = await deleteStudents(user.id, { mode: 'classroom', classroomId: cid });
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  return NextResponse.json(
    { message: 'กรุณาระบุ classroom_id, ids หรือ all=true ในการลบนักเรียน' },
    { status: 400 }
  );
}, 'เกิดข้อผิดพลาดในการลบนักเรียน');
