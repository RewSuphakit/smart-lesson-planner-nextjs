import prisma from '@/lib/prisma';
import { resolveTargetWeeks, resolveCurrentTeachingWeek } from '@/lib/semester';
import { getAttendanceConfig, computeAbsentConversion } from '@/lib/formatters';
import {
  extractClassroomWeights,
  normalizeGradeCriteria,
  calculateStudentGradeSummary,
} from '@/lib/gradeCalculator';
import {
  checkBindRateLimit,
  checkRateLimitAsync,
  recordSuccessfulQueryAsync,
  recordUserActivity,
  getDailyQuotaStatusAsync,
} from '@/lib/lineRateLimit';
import { isValidStudentVerifyInput, matchesStudentNameVerification } from '@/lib/studentVerification';
import {
  LineEvent,
  replyMessage,
  textMessage,
  buildAttendanceFlexMessage,
  buildScoreFlexMessage,
  buildClassroomSelectionFlex,
  buildMissingTasksFlexMessage,
  buildHelpMessage,
  MissingTaskWeek,
} from '@/lib/line';
import { resolveStudentContext } from '@/lib/line/studentContext';

/**
 * Handles incoming LINE text message commands.
 */
export async function handleTextMessageEvent(
  event: LineEvent,
  text: string,
  lineUserId: string,
  accessToken: string,
  teacherUserId: number
): Promise<void> {
  if (!event.replyToken) return;
  const replyToken = event.replyToken;
  const lowerText = text.toLowerCase();

  // --- Help / วิธีใช้ ---
  if (['วิธีใช้', 'help', 'ช่วยเหลือ', 'คำสั่ง', 'เมนู', 'menu'].includes(lowerText)) {
    recordUserActivity(lineUserId);
    await replyMessage(replyToken, [buildHelpMessage()], accessToken);
    return;
  }

  // --- Quota / Daily status: "โควต้า" / "สิทธิ์" / "สถานะ" ---
  if (['โควต้า', 'quota', 'สิทธิ์', 'เช็คสิทธิ์', 'สถานะการเช็ค', 'สถานะโควต้า'].includes(lowerText)) {
    recordUserActivity(lineUserId);
    const { binding } = await resolveStudentContext(lineUserId, teacherUserId);
    if (!binding) {
      await replyMessage(
        replyToken,
        [textMessage('❌ ยังไม่ได้ผูกบัญชี กรุณาพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" ก่อนใช้งานครับ')],
        accessToken
      );
      return;
    }
    const statusMsg = await getDailyQuotaStatusAsync(lineUserId, binding.studentCode, binding.classroomId);
    await replyMessage(replyToken, [textMessage(statusMsg)], accessToken);
    return;
  }

  // --- Bind account (PDPA verified): "ผูก 12345 สมชาย" ---
  const bindMatch = text.match(/^(?:ผูก|bind|register|ลงทะเบียน)(?:\s+(.*))?$/i);
  if (bindMatch) {
    recordUserActivity(lineUserId);
    const argsStr = (bindMatch[1] || '').trim();
    const parts = argsStr.split(/\s+/).filter(Boolean);
    const studentCode = parts[0] || '';
    const verifyName = parts.slice(1).join(' ').trim();
    if (!studentCode || !verifyName) {
      await replyMessage(
        replyToken,
        [
          textMessage(
            '🔐 เพื่อคุ้มครองข้อมูลส่วนบุคคล (PDPA)\n' +
            'กรุณาระบุทั้ง "รหัสนักเรียน" และ "ชื่อหรือนามสกุล" เพื่อยืนยันตัวตน\n\n' +
            'ตัวอย่าง:\nผูก 65001 สมชาย'
          ),
        ],
        accessToken
      );
      return;
    }
    await handleBind(replyToken, lineUserId, studentCode, verifyName, accessToken, teacherUserId);
    return;
  }

  // --- Unbind / ลบการผูก: "ยกเลิก" / "ลบ" / "ลบการผูก" / "ปลดผูก" ---
  const isUnbind =
    /^(?:ยกเลิก|ลบ|ปลด|unbind|unlink|delete|remove|reset|รีเซ็ต|รีเซต)(?:\s*(?:การผูก|ผูก|บัญชี|เชื่อมต่อ)?(?:\s+\S+)?)?$/i.test(text);
  if (isUnbind) {
    recordUserActivity(lineUserId);
    await handleUnbind(replyToken, lineUserId, accessToken);
    return;
  }

  // --- Change classroom: "เปลี่ยนวิชา" ---
  if (['เปลี่ยนวิชา', 'เปลี่ยน', 'switch', 'เลือกวิชา'].includes(lowerText)) {
    recordUserActivity(lineUserId);
    await handleSwitchClassroom(replyToken, lineUserId, accessToken, teacherUserId);
    return;
  }

  // --- Missing tasks queries: "งานค้าง" / "งานที่ขาด" / "การบ้าน" / "เช็คงาน" ---
  const normalizedText = lowerText.replace(/\s+/g, '');
  const missingKeywords = [
    'งานค้าง', 'ค้างงาน', 'งานที่ขาด', 'งานขาด', 'ขาดงาน', 'เช็คงาน', 'เช็คงานขาด',
    'เช็คงานค้าง', 'การบ้าน', 'การบ้านค้าง', 'เช็คการบ้าน', 'งานที่ยังไม่ส่ง',
    'งาน', 'homework', 'task', 'tasks', 'missing',
  ];
  const isMissingQuery =
    missingKeywords.includes(normalizedText) ||
    /(?:เช็ค|ดู|มี)?(?:งาน|การบ้าน)(?:ค้าง|ขาด|ที่ขาด|ที่ยังไม่ส่ง)/i.test(normalizedText) ||
    /^(?:เช็ค)?(?:งาน|การบ้าน)(?:ค้าง|ขาด|ที่ขาด|ที่ยังไม่ส่ง)?$/i.test(normalizedText);

  if (isMissingQuery) {
    await handleMissingTasksQuery(replyToken, lineUserId, accessToken, teacherUserId);
    return;
  }

  // --- Score/Grade queries ---
  if (['คะแนน', 'เกรด', 'score', 'grade', 'ผลคะแนน', 'ผลเกรด', 'ผลการเรียน'].includes(lowerText)) {
    await handleScoreQuery(replyToken, lineUserId, accessToken, teacherUserId);
    return;
  }

  // --- Attendance queries ---
  if (['เข้าเรียน', 'ขาด', 'สาย', 'ลา', 'attendance', 'ขาดเรียน', 'มาเรียน', 'สถิติ', 'เช็คชื่อ'].includes(lowerText)) {
    await handleAttendanceQuery(replyToken, lineUserId, accessToken, teacherUserId);
    return;
  }

  // --- Unknown command → show help ---
  await replyMessage(
    replyToken,
    [textMessage('🤔 ไม่เข้าใจคำสั่ง\nพิมพ์ "วิธีใช้" เพื่อดูคำสั่งทั้งหมด')],
    accessToken
  );
}

export async function handleBind(
  replyToken: string,
  lineUserId: string,
  studentCode: string,
  verifyName: string,
  accessToken: string,
  _teacherUserId: number
): Promise<void> {
  // Anti-brute-force rate limit per LINE user
  const bindLimit = checkBindRateLimit(lineUserId);
  if (!bindLimit.allowed) {
    await replyMessage(
      replyToken,
      [textMessage(bindLimit.message || '⏳ กรุณารอสักครู่แล้วลองใหม่อีกครั้ง')],
      accessToken
    );
    return;
  }

  if (!isValidStudentVerifyInput(verifyName)) {
    await replyMessage(
      replyToken,
      [textMessage('❌ กรุณาระบุชื่อหรือนามสกุล (อย่างน้อย 2 ตัวอักษร) ต่อท้ายรหัสนักเรียน เช่น "ผูก 65001 สมชาย"')],
      accessToken
    );
    return;
  }

  // Search all classrooms for this student across all teachers (Shared Bot model)
  const allStudents = await prisma.student.findMany({
    where: {
      studentCode,
      classroomId: { not: null },
    },
    include: {
      classroom: {
        select: {
          id: true,
          name: true,
          isPortalEnabled: true,
          semester: { select: { termNumber: true, academicYear: true, isActive: true } },
          user: { select: { name: true } },
        },
      },
    },
  });

  // Verify student name against candidate records (prevents unauthenticated studentCode enumeration)
  const verifiedStudents = allStudents.filter((s) =>
    matchesStudentNameVerification(s.name, verifyName)
  );

  if (verifiedStudents.length === 0) {
    await replyMessage(
      replyToken,
      [
        textMessage(
          '❌ ไม่พบข้อมูลนักเรียน หรือรหัสนักเรียนและชื่อ-นามสกุลไม่ตรงกัน\n' +
          'กรุณาตรวจสอบและพิมพ์ใหม่ เช่น "ผูก 65001 สมชาย"'
        ),
      ],
      accessToken
    );
    return;
  }

  // Prefer active-semester (or unassigned-semester) classrooms so cloned past terms don't clutter binding
  const activeStudents = verifiedStudents.filter(
    (s) => s.classroom && (!s.classroom.semester || s.classroom.semester.isActive)
  );
  const students = activeStudents.length > 0 ? activeStudents : verifiedStudents;

  // Do not bind or leak student name if every matching classroom currently disables Portal access
  if (students.every((s) => !s.classroom?.isPortalEnabled)) {
    await replyMessage(
      replyToken,
      [textMessage('🔒 ขณะนี้ครูผู้สอนปิดระบบตรวจสอบผลการเรียนชั่วคราว ยังไม่สามารถผูกบัญชีได้ในขณะนี้')],
      accessToken
    );
    return;
  }

  const existingBinding = await prisma.lineBinding.findFirst({
    where: { lineUserId, studentCode },
  });

  if (existingBinding) {
    await replyMessage(
      replyToken,
      [textMessage('✅ บัญชี LINE ของคุณผูกกับข้อมูลนักเรียนอยู่แล้ว\n\nพิมพ์ "คะแนน" หรือ "เข้าเรียน" เพื่อดูข้อมูล')],
      accessToken
    );
    return;
  }

  // Remove old bindings for this LINE user (one LINE → one student)
  await prisma.lineBinding.deleteMany({
    where: { lineUserId },
  });

  const classroomId = students.length === 1 ? students[0].classroomId : null;

  await prisma.lineBinding.create({
    data: {
      lineUserId,
      studentCode,
      classroomId,
    },
  });

  if (students.length === 1) {
    const teacherName = students[0].classroom?.user?.name ? `\n👨‍🏫 ผู้สอน: ${students[0].classroom.user.name}` : '';
    const isPortalOpen = students[0].classroom?.isPortalEnabled !== false;
    const footerHint = isPortalOpen
      ? `พิมพ์ "คะแนน" หรือ "เข้าเรียน" เพื่อดูข้อมูล`
      : `🔒 หมายเหตุ: ขณะนี้ครูผู้สอนปิดการเข้าดูชั่วคราว คุณจะสามารถเช็คคะแนนและเวลาเรียนได้เมื่อครูเปิดระบบ`;
    await replyMessage(
      replyToken,
      [
        textMessage(
          `✅ ผูกบัญชีสำเร็จ!\n\n` +
          `👤 ${students[0].name}\n` +
          `📚 ${students[0].classroom?.name}${teacherName}\n\n` +
          footerHint
        ),
      ],
      accessToken
    );
  } else {
    const classrooms = students
      .filter((s) => s.classroom)
      .map((s) => ({
        classroomId: s.classroom!.id,
        classroomName: s.classroom!.name,
        teacherName: s.classroom!.user?.name || '',
        isPortalEnabled: s.classroom!.isPortalEnabled,
      }));

    await replyMessage(
      replyToken,
      [
        textMessage(`✅ ผูกบัญชีสำเร็จ! คุณ ${students[0].name}\nกรุณาเลือกวิชาที่ต้องการดูข้อมูลด้านล่าง:`),
        buildClassroomSelectionFlex(students[0].name, classrooms),
      ],
      accessToken
    );
  }
}

export async function handleUnbind(
  replyToken: string,
  lineUserId: string,
  accessToken: string
): Promise<void> {
  const existing = await prisma.lineBinding.findFirst({
    where: { lineUserId },
  });

  let studentName = '';
  if (existing?.studentCode) {
    const student = await prisma.student.findFirst({
      where: { studentCode: existing.studentCode },
      select: { name: true },
    });
    studentName = student?.name || '';
  }

  const deleted = await prisma.lineBinding.deleteMany({
    where: { lineUserId },
  });

  if (deleted.count === 0) {
    await replyMessage(
      replyToken,
      [textMessage('ℹ️ ไม่พบบัญชีที่ผูกอยู่กับ LINE นี้\n\nพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" เพื่อเริ่มต้นใช้งาน')],
      accessToken
    );
  } else {
    const infoText = studentName ? ` (${studentName})` : '';
    await replyMessage(
      replyToken,
      [
        textMessage(
          `✅ ลบการผูกบัญชี${infoText} เรียบร้อยแล้ว\n\n` +
          `คุณสามารถพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" เพื่อผูกบัญชีใหม่ได้ตลอดเวลา`
        ),
      ],
      accessToken
    );
  }
}

export async function handleSwitchClassroom(
  replyToken: string,
  lineUserId: string,
  accessToken: string,
  _teacherUserId: number
): Promise<void> {
  const binding = await prisma.lineBinding.findFirst({
    where: { lineUserId },
  });

  if (!binding) {
    await replyMessage(
      replyToken,
      [textMessage('❌ ยังไม่ได้ผูกบัญชี\nกรุณาพิมพ์ "ผูก <รหัสนักเรียน> <ชื่อหรือนามสกุล>" ก่อน')],
      accessToken
    );
    return;
  }

  const allStudents = await prisma.student.findMany({
    where: {
      studentCode: binding.studentCode,
      classroomId: { not: null },
    },
    include: {
      classroom: {
        select: {
          id: true,
          name: true,
          isPortalEnabled: true,
          semester: { select: { termNumber: true, academicYear: true, isActive: true } },
          user: { select: { name: true } },
        },
      },
    },
  });

  const activeStudents = allStudents.filter(
    (s) => s.classroom && (!s.classroom.semester || s.classroom.semester.isActive)
  );
  const students = activeStudents.length > 0 ? activeStudents : allStudents;

  if (students.length <= 1) {
    const onlyClassroom = students[0]?.classroom;
    if (onlyClassroom && !onlyClassroom.isPortalEnabled) {
      await replyMessage(
        replyToken,
        [textMessage(`🔒 คุณมีเพียงวิชาเดียวคือ "${onlyClassroom.name}" และขณะนี้ครูผู้สอนปิดการเข้าดูชั่วคราว`)],
        accessToken
      );
      return;
    }
    await replyMessage(
      replyToken,
      [textMessage('ℹ️ มีเพียงวิชาเดียว ไม่สามารถเปลี่ยนได้')],
      accessToken
    );
    return;
  }

  const name = students[0].name;
  const classrooms = students
    .filter((s) => s.classroom)
    .map((s) => ({
      classroomId: s.classroom!.id,
      classroomName: s.classroom!.name,
      teacherName: s.classroom!.user?.name || '',
      isPortalEnabled: s.classroom!.isPortalEnabled,
    }));

  await replyMessage(replyToken, [buildClassroomSelectionFlex(name, classrooms)], accessToken);
}

export async function handleScoreQuery(
  replyToken: string,
  lineUserId: string,
  accessToken: string,
  teacherUserId: number
): Promise<void> {
  const { binding, student, classroom, errorMsg } = await resolveStudentContext(
    lineUserId,
    teacherUserId
  );

  if (errorMsg || !binding || !student || !classroom) {
    if (errorMsg === 'NEED_CLASSROOM') {
      await handleSwitchClassroom(replyToken, lineUserId, accessToken, teacherUserId);
    } else {
      await replyMessage(replyToken, [textMessage(errorMsg || '❌ เกิดข้อผิดพลาด')], accessToken);
    }
    return;
  }

  // Rate limit check: 1 check per day per category (Serverless/DB-synced)
  const rateLimit = await checkRateLimitAsync({
    lineUserId,
    studentCode: student.studentCode || binding.studentCode,
    classroomId: classroom.id,
    category: 'score',
  });

  if (!rateLimit.allowed) {
    await replyMessage(
      replyToken,
      [textMessage(rateLimit.message || '⚠️ คุณได้ตรวจสอบข้อมูลของวันนี้ไปแล้วครับ')],
      accessToken
    );
    return;
  }

  const targetWeeks = resolveTargetWeeks(classroom);
  const weightsConfig = extractClassroomWeights(classroom);
  const {
    assignmentWeight: weightAssign,
    postTestWeight: weightPostTest,
    affectiveWeight: weightAffective,
    midtermWeight: weightMidterm,
    finalWeight: weightFinal,
    totalWeightSum,
  } = weightsConfig;

  const attConfig = getAttendanceConfig(classroom);

  const [structures, studentScores, attendanceRecords, dbCriteria] = await Promise.all([
    prisma.scoreStructure.findMany({
      where: { classroomId: classroom.id },
      orderBy: { lessonNumber: 'asc' },
    }),
    prisma.studentScore.findMany({
      where: { studentId: student.id, classroomId: classroom.id },
      orderBy: { lessonNumber: 'asc' },
    }),
    prisma.attendance.findMany({
      where: { studentId: student.id, classroomId: classroom.id },
    }),
    prisma.gradeCriteria.findMany({
      where: { classroomId: classroom.id },
      orderBy: { minScore: 'desc' },
    }),
  ]);

  const activeStructures = structures.filter((st) => st.lessonNumber <= targetWeeks);
  let maxAssignRaw = activeStructures.reduce((sum, st) => sum + Number(st.maxAssignmentScore ?? 0), 0);
  let maxPostTestRaw = activeStructures.reduce((sum, st) => sum + Number(st.maxPostTestScore ?? 0), 0);
  if (maxAssignRaw === 0) maxAssignRaw = targetWeeks * 10;
  if (maxPostTestRaw === 0) maxPostTestRaw = targetWeeks * 10;

  let absentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  for (const a of attendanceRecords) {
    if (a.status === 'absent') absentCount++;
    else if (a.status === 'late') lateCount++;
    else if (a.status === 'leave') leaveCount++;
  }

  const attConv = computeAbsentConversion(
    { absent: absentCount, late: lateCount, leave: leaveCount },
    attConfig
  );
  const isF = attConv.isF;

  let sumAssignRaw = 0;
  let sumPostTestRaw = 0;
  for (const sc of studentScores) {
    if (sc.lessonNumber > targetWeeks) continue;
    if (sc.assignmentScore !== null) sumAssignRaw += Number(sc.assignmentScore);
    if (sc.postTestScore !== null) sumPostTestRaw += Number(sc.postTestScore);
  }

  const criteria = normalizeGradeCriteria(dbCriteria);
  const calc = calculateStudentGradeSummary({
    sumAssignRaw,
    maxAssignRaw,
    sumPostTestRaw,
    maxPostTestRaw,
    midtermScore: student.midtermScore,
    finalScore: student.finalScore,
    examStatus: student.examStatus,
    baseAffectiveScore: student.affectiveScore,
    absentCount,
    lateCount,
    isF,
    weights: weightsConfig,
    criteria,
  });

  let replySucceeded = false;
  try {
    await replyMessage(
      replyToken,
      [
        buildScoreFlexMessage({
          studentName: student.name,
          classroomName: classroom.name,
          grade: calc.grade,
          percentage: calc.percentage,
          totalScore: calc.totalScore,
          maxScore: totalWeightSum,
          scaledAssignment: calc.scaledAssign,
          maxAssignment: weightAssign,
          scaledPostTest: calc.scaledPostTest,
          maxPostTest: weightPostTest,
          scaledMidterm: calc.scaledMidterm,
          maxMidterm: weightMidterm,
          scaledFinal: calc.scaledFinal,
          maxFinal: weightFinal,
          affectiveScore: calc.affectiveScore,
          maxAffective: weightAffective,
        }),
      ],
      accessToken
    );
    replySucceeded = true;
  } catch (err) {
    console.error('Score flex reply error, falling back to text:', err);
    try {
      await replyMessage(
        replyToken,
        [
          textMessage(
            `📊 สรุปคะแนน\n` +
            `👤 ${student.name}\n` +
            `📚 ${classroom.name}\n\n` +
            `🏆 เกรด: ${calc.grade}\n` +
            `📈 ร้อยละ: ${calc.percentage}%\n` +
            `🎯 คะแนนรวม: ${calc.totalScore}/${totalWeightSum}`
          ),
        ],
        accessToken
      );
      replySucceeded = true;
    } catch (fallbackErr) {
      console.error('Score text fallback reply error:', fallbackErr);
    }
  }

  if (replySucceeded) {
    await recordSuccessfulQueryAsync({
      lineUserId,
      studentCode: student.studentCode || binding.studentCode,
      classroomId: classroom.id,
      category: 'score',
    });
  }
}

export async function handleAttendanceQuery(
  replyToken: string,
  lineUserId: string,
  accessToken: string,
  teacherUserId: number
): Promise<void> {
  const { binding, student, classroom, errorMsg } = await resolveStudentContext(
    lineUserId,
    teacherUserId
  );

  if (errorMsg || !binding || !student || !classroom) {
    if (errorMsg === 'NEED_CLASSROOM') {
      await handleSwitchClassroom(replyToken, lineUserId, accessToken, teacherUserId);
    } else {
      await replyMessage(replyToken, [textMessage(errorMsg || '❌ เกิดข้อผิดพลาด')], accessToken);
    }
    return;
  }

  const rateLimit = await checkRateLimitAsync({
    lineUserId,
    studentCode: student.studentCode || binding.studentCode,
    classroomId: classroom.id,
    category: 'attendance',
  });

  if (!rateLimit.allowed) {
    await replyMessage(
      replyToken,
      [textMessage(rateLimit.message || '⚠️ คุณได้ตรวจสอบข้อมูลของวันนี้ไปแล้วครับ')],
      accessToken
    );
    return;
  }

  const attConfig = getAttendanceConfig(classroom);

  const attendanceRecords = await prisma.attendance.findMany({
    where: { studentId: student.id, classroomId: classroom.id },
  });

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
  const remaining = attConv.remaining;
  const isF = attConv.isF;
  const attendancePercent = attConv.attendancePercent;

  let status: 'safe' | 'warning' | 'critical' = 'safe';
  if (isF || remaining < 0) {
    status = 'critical';
  } else if (remaining <= 2) {
    status = 'warning';
  }

  let replySucceeded = false;
  try {
    await replyMessage(
      replyToken,
      [
        buildAttendanceFlexMessage({
          studentName: student.name,
          classroomName: classroom.name,
          present: presentCount,
          late: lateCount,
          absent: absentCount,
          leave: leaveCount,
          totalConverted,
          maxAllowed: maxAllowedAbsences,
          remaining,
          percent: attendancePercent,
          status,
          isF,
        }),
      ],
      accessToken
    );
    replySucceeded = true;
  } catch (err) {
    console.error('Attendance flex reply error, falling back to text:', err);
    try {
      await replyMessage(
        replyToken,
        [
          textMessage(
            `📋 สถิติการเข้าเรียน\n` +
            `👤 ${student.name}\n` +
            `📚 ${classroom.name}\n\n` +
            `🟢 มาเรียน: ${presentCount} ครั้ง\n` +
            `🟡 สาย: ${lateCount} ครั้ง\n` +
            `🔴 ขาด: ${absentCount} ครั้ง\n` +
            `🔵 ลา: ${leaveCount} ครั้ง\n\n` +
            `ขาดรวม: ${totalConverted}/${maxAllowedAbsences}\n` +
            `เหลือขาดได้อีก: ${remaining} ครั้ง\n` +
            `อัตราเข้าเรียน: ${attendancePercent}%`
          ),
        ],
        accessToken
      );
      replySucceeded = true;
    } catch (fallbackErr) {
      console.error('Attendance text fallback reply error:', fallbackErr);
    }
  }

  if (replySucceeded) {
    await recordSuccessfulQueryAsync({
      lineUserId,
      studentCode: student.studentCode || binding.studentCode,
      classroomId: classroom.id,
      category: 'attendance',
    });
  }
}

export async function handleMissingTasksQuery(
  replyToken: string,
  lineUserId: string,
  accessToken: string,
  teacherUserId: number
): Promise<void> {
  const { binding, student, classroom, errorMsg } = await resolveStudentContext(
    lineUserId,
    teacherUserId
  );

  if (errorMsg || !binding || !student || !classroom) {
    if (errorMsg === 'NEED_CLASSROOM') {
      await handleSwitchClassroom(replyToken, lineUserId, accessToken, teacherUserId);
    } else {
      await replyMessage(replyToken, [textMessage(errorMsg || '❌ เกิดข้อผิดพลาด')], accessToken);
    }
    return;
  }

  const rateLimit = await checkRateLimitAsync({
    lineUserId,
    studentCode: student.studentCode || binding.studentCode,
    classroomId: classroom.id,
    category: 'tasks',
  });

  if (!rateLimit.allowed) {
    await replyMessage(
      replyToken,
      [textMessage(rateLimit.message || '⚠️ คุณได้ตรวจสอบข้อมูลของวันนี้ไปแล้วครับ')],
      accessToken
    );
    return;
  }

  const targetWeeks = resolveTargetWeeks(classroom);

  const [structures, studentScores, latestScoreInClassroom, classroomAttendanceDates, classroomWeeklySchedules] =
    await Promise.all([
      prisma.scoreStructure.findMany({
        where: { classroomId: classroom.id },
        orderBy: { lessonNumber: 'asc' },
      }),
      prisma.studentScore.findMany({
        where: { studentId: student.id, classroomId: classroom.id },
        orderBy: { lessonNumber: 'asc' },
      }),
      prisma.studentScore.findFirst({
        where: {
          classroomId: classroom.id,
          OR: [
            { assignmentScore: { not: null, gt: 0 } },
            { postTestScore: { not: null, gt: 0 } },
          ],
        },
        orderBy: { lessonNumber: 'desc' },
        select: { lessonNumber: true },
      }),
      prisma.attendance.findMany({
        where: { classroomId: classroom.id },
        select: { date: true },
        distinct: ['date'],
        orderBy: { date: 'asc' },
      }),
      prisma.weeklySchedule.findMany({
        where: { classroomId: classroom.id },
        select: { dayOfWeek: true },
      }),
    ]);

  const earliestAttendanceDate = classroomAttendanceDates.length > 0 ? classroomAttendanceDates[0].date : null;
  const effectiveStartDate =
    classroom.semesterStartDate ||
    classroom.semester?.startDate ||
    earliestAttendanceDate;
  const highestRecordedWeek = latestScoreInClassroom?.lessonNumber || 0;
  const timetableDays = Array.from(new Set(classroomWeeklySchedules.map((ws) => ws.dayOfWeek)));

  const maxWeekToCheck = resolveCurrentTeachingWeek({
    startDate: effectiveStartDate,
    totalWeeks: targetWeeks,
    highestScoredWeek: highestRecordedWeek,
    attendanceDatesCount: classroomAttendanceDates.length,
    timetableDays,
  });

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

  const missingWeeks: MissingTaskWeek[] = [];
  let totalMissing = 0;
  let totalCompleted = 0;

  for (let w = 1; w <= maxWeekToCheck; w++) {
    const st = structureMap.get(w);
    const sc = scoresMap.get(w);

    const maxAssignment = st ? Number(st.maxAssignmentScore ?? 0) : 10;
    const maxPostTest = st ? Number(st.maxPostTestScore ?? 0) : 10;
    const assignmentScore = sc?.assignmentScore ?? null;
    const postTestScore = sc?.postTestScore ?? null;

    const hasAssignment = maxAssignment > 0;
    const hasPostTest = maxPostTest > 0;

    const isMissingAssignment = hasAssignment && (assignmentScore === null || assignmentScore === 0);
    const isMissingPostTest = hasPostTest && (postTestScore === null || postTestScore === 0);

    if (hasAssignment) {
      if (isMissingAssignment) totalMissing++;
      else totalCompleted++;
    }

    if (hasPostTest) {
      if (isMissingPostTest) totalMissing++;
      else totalCompleted++;
    }

    if (isMissingAssignment || isMissingPostTest) {
      missingWeeks.push({
        lessonNumber: w,
        lessonName: st?.lessonName || `สัปดาห์ที่ ${w}`,
        missingAssignment: isMissingAssignment,
        missingPostTest: isMissingPostTest,
        maxAssignmentScore: maxAssignment,
        maxPostTestScore: maxPostTest,
      });
    }
  }

  let replySucceeded = false;
  try {
    await replyMessage(
      replyToken,
      [
        buildMissingTasksFlexMessage({
          studentName: student.name,
          classroomName: classroom.name,
          totalMissing,
          totalCompleted,
          weeks: missingWeeks,
        }),
      ],
      accessToken
    );
    replySucceeded = true;
  } catch (err) {
    console.error('Missing tasks flex reply error, falling back to text:', err);
    try {
      if (missingWeeks.length === 0) {
        await replyMessage(
          replyToken,
          [
            textMessage(
              `🎉 ยอดเยี่ยมมาก!\n` +
              `👤 ${student.name}\n` +
              `📚 ${classroom.name}\n\n` +
              `คุณไม่มีงานค้างเลย ส่งงานครบทุกสัปดาห์แล้ว 💯`
            ),
          ],
          accessToken
        );
      } else {
        const weekLines = missingWeeks.slice(0, 10).map((w) => {
          const details: string[] = [];
          if (w.missingAssignment) details.push(`• 📝 ใบงาน/การบ้าน (${w.maxAssignmentScore} คะแนน)`);
          if (w.missingPostTest) details.push(`• 📊 แบบทดสอบ (${w.maxPostTestScore} คะแนน)`);
          return `📌 สัปดาห์ที่ ${w.lessonNumber}: ${w.lessonName}\n${details.join('\n')}`;
        });

        const moreText = missingWeeks.length > 10 ? `\n...และอีก ${missingWeeks.length - 10} สัปดาห์` : '';

        await replyMessage(
          replyToken,
          [
            textMessage(
              `📝 รายการงานค้าง / ยังไม่ส่ง\n` +
              `👤 ${student.name}\n` +
              `📚 ${classroom.name}\n\n` +
              `🔴 ค้างส่ง: ${totalMissing} งาน\n` +
              `🟢 ส่งแล้ว: ${totalCompleted} งาน\n\n` +
              weekLines.join('\n\n') +
              moreText +
              `\n\n💡 ติดต่อครูผู้สอนเพื่อส่งงานหรือสอบแก้ตัวย้อนหลัง`
            ),
          ],
          accessToken
        );
      }
      replySucceeded = true;
    } catch (fallbackErr) {
      console.error('Missing tasks text fallback reply error:', fallbackErr);
    }
  }

  if (replySucceeded) {
    await recordSuccessfulQueryAsync({
      lineUserId,
      studentCode: student.studentCode || binding.studentCode,
      classroomId: classroom.id,
      category: 'tasks',
    });
  }
}
