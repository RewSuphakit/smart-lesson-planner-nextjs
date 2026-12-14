import { NextResponse } from 'next/server';
import { withAuth } from '@/lib/apiHandler';
import {
  validateData,
  SaveScoreStructureSchema,
  SaveLessonScoresSchema,
  SaveBulkScoresSchema,
} from '@/lib/validation';
import {
  getScoreMatrix,
  getScoreStructures,
  getClassroomScores,
  saveScoreStructures,
  saveLessonScores,
  saveBulkScores,
} from '@/lib/scoreService';

export const GET = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const classroomId = searchParams.get('classroom_id');
  const lessonNumber = searchParams.get('lesson_number');
  const mode = searchParams.get('mode');

  if (!classroomId) {
    return NextResponse.json({ message: 'classroom_id required' }, { status: 400 });
  }

  const numericClassroomId = Number(classroomId);
  if (!Number.isInteger(numericClassroomId) || numericClassroomId <= 0) {
    return NextResponse.json({ message: 'Invalid classroom_id' }, { status: 400 });
  }

  if (mode === 'matrix') {
    const matrixData = await getScoreMatrix(user.id, numericClassroomId);
    if (!matrixData) {
      return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
    }
    return NextResponse.json({ data: matrixData });
  }

  if (searchParams.get('type') === 'structure') {
    const mappedStructures = await getScoreStructures(user.id, numericClassroomId);
    if (!mappedStructures) {
      return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
    }
    return NextResponse.json({ data: mappedStructures });
  }

  if (lessonNumber) {
    const numericLesson = Number(lessonNumber);
    if (!Number.isInteger(numericLesson) || numericLesson < 1) {
      return NextResponse.json({ message: 'Invalid lesson_number' }, { status: 400 });
    }
    const scores = await getClassroomScores(user.id, numericClassroomId, numericLesson);
    if (!scores) {
      return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
    }
    return NextResponse.json({ data: scores });
  }

  const scores = await getClassroomScores(user.id, numericClassroomId);
  if (!scores) {
    return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });
  }
  return NextResponse.json({ data: scores });
}, 'Failed to get scores');

export const POST = withAuth(async (request, user) => {
  const { searchParams } = new URL(request.url);
  const body = await request.json();

  const classroomId = Number(body.classroom_id || searchParams.get('classroom_id'));
  if (!Number.isInteger(classroomId) || classroomId <= 0) {
    return NextResponse.json({ message: 'Invalid classroom_id' }, { status: 400 });
  }

  if (body.type === 'structure' || searchParams.get('type') === 'structure' || body.structures) {
    const validation = validateData(body, SaveScoreStructureSchema);
    if (!validation.success) {
      return validation.response;
    }

    const result = await saveScoreStructures(user.id, classroomId, validation.data.structures);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  if (body.scores && body.lesson_number !== undefined) {
    const validation = validateData(body, SaveLessonScoresSchema);
    if (!validation.success) {
      return validation.response;
    }

    const result = await saveLessonScores(
      user.id,
      classroomId,
      validation.data.lesson_number,
      validation.data.scores
    );
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  if (body.scores && body.lesson_number === undefined) {
    const validation = validateData(body, SaveBulkScoresSchema);
    if (!validation.success) {
      return validation.response;
    }

    const result = await saveBulkScores(user.id, classroomId, validation.data.scores);
    if (!result.success) {
      return NextResponse.json({ message: result.message }, { status: result.status });
    }
    return NextResponse.json(result.data);
  }

  return NextResponse.json({ message: 'Invalid request payload' }, { status: 400 });
}, 'Failed to save scores');
