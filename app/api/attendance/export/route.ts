import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, AuthError, handleAuthError } from '@/lib/auth';
import { normalizeAttendanceDate } from '@/lib/formatters';
import { getClassroomDayNotes, FormattedDayNote } from '@/lib/attendanceDayNoteService';
import * as XLSX from 'xlsx';
import {
  buildStudentSectionGroups,
  compareStudentsBySectionAndCode,
  normalizeGradeLevel,
  normalizeBranchDisplay,
} from '@/lib/studentSections';

function getExcelColumnLetter(colIndex: number): string {
  let letter = '';
  let temp = colIndex;
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

const THAI_STATUS_SHORT: Record<string, string> = {
  present: 'มา',
  late: 'สาย',
  absent: 'ขาด',
  leave: 'ลา',
};

const THAI_STATUS_FULL: Record<string, string> = {
  present: 'มาเรียน',
  late: 'สาย',
  absent: 'ขาด',
  leave: 'ลา',
};

const DAY_NOTE_SHORT_LABEL: Record<string, string> = {
  activity: 'กิจกรรม',
  holiday: 'วันหยุด',
  no_class: 'งดสอน',
};

export async function GET(request: NextRequest) {
  try {
    const user = requireAuth(request);
    const { searchParams } = new URL(request.url);
    const classroomId = searchParams.get('classroom_id');
    const startDate = searchParams.get('start_date');
    const endDate = searchParams.get('end_date');
    const sectionKey = searchParams.get('section_key');
    const splitSheets = searchParams.get('split_sheets') !== 'false';
    const fileFormat = searchParams.get('file_format') || searchParams.get('format') || 'xlsx';

    if (!classroomId) {
      return NextResponse.json({ message: 'classroom_id required' }, { status: 400 });
    }

    // Verify classroom ownership and get settings
    const classroom = await prisma.classroom.findFirst({
      where: { id: Number(classroomId), userId: user.id },
      select: {
        id: true,
        name: true,
        lateToAbsentRatio: true,
        leaveToAbsentRatio: true,
        totalClasses: true,
        minAttendancePercent: true,
      },
    });
    if (!classroom) return NextResponse.json({ message: 'Classroom not found or unauthorized' }, { status: 404 });

    const ratioLate = classroom.lateToAbsentRatio || 3;
    const ratioLeave = classroom.leaveToAbsentRatio || 2;
    const totalClasses = classroom.totalClasses || 40;
    const minAttPercent = classroom.minAttendancePercent || 80;
    const maxAllowedAbsences = Math.floor(totalClasses * ((100 - minAttPercent) / 100));

    // Build the query filter for records within range
    const where: Record<string, unknown> = { classroomId: Number(classroomId) };
    try {
      if (startDate) where.date = { ...(where.date as Record<string, unknown> || {}), gte: normalizeAttendanceDate(startDate) };
      if (endDate) where.date = { ...(where.date as Record<string, unknown> || {}), lte: normalizeAttendanceDate(endDate) };
    } catch {
      return NextResponse.json({ message: 'Invalid date format' }, { status: 400 });
    }

    // Fetch students, range records, overall grouped counts, and day notes in parallel
    const [rawStudents, allRecords, overallCountsGrouped, dayNotesList] = await Promise.all([
      prisma.student.findMany({
        where: { classroomId: Number(classroomId), userId: user.id },
        select: { id: true, name: true, studentCode: true, gradeLevel: true, branch: true },
        orderBy: [{ gradeLevel: 'asc' }, { studentCode: 'asc' }, { name: 'asc' }]
      }),
      // Only studentId/date/status are read below. No extra bound is added: without start_date/end_date
      // the export is intentionally "all records" (and the Thai summary needs every date column).
      prisma.attendance.findMany({
        where,
        select: { studentId: true, date: true, status: true },
        orderBy: { date: 'asc' }
      }),
      prisma.attendance.groupBy({
        by: ['studentId', 'status'],
        where: { classroomId: Number(classroomId) },
        _count: true,
      }),
      getClassroomDayNotes(user.id, Number(classroomId), startDate || undefined, endDate || undefined),
    ]);

    const dayNoteByDate = new Map<string, FormattedDayNote>();
    for (const dn of dayNotesList || []) {
      dayNoteByDate.set(dn.date, dn);
    }

    const sortedAllStudents = [...rawStudents].sort(compareStudentsBySectionAndCode);
    const { groups: sectionGroups, hasMultipleSections, sharedBranch } = buildStudentSectionGroups(sortedAllStudents);

    // Build lookup map of section metadata per student
    const studentSectionMeta = new Map<
      number,
      { key: string; label: string; fullLabel: string; shortSheetName: string; gradeLevel: string; branch: string }
    >();
    for (const grp of sectionGroups) {
      for (const stu of grp.students) {
        studentSectionMeta.set(stu.id, {
          key: grp.key,
          label: grp.label,
          fullLabel: grp.fullLabel,
          shortSheetName: grp.shortSheetName,
          gradeLevel: normalizeGradeLevel(stu.gradeLevel),
          branch: normalizeBranchDisplay(stu.branch),
        });
      }
    }

    // Apply optional section_key filter
    const activeSectionGroup =
      sectionKey && sectionKey !== 'all'
        ? sectionGroups.find(g => g.key === sectionKey) ?? null
        : null;

    const students = activeSectionGroup ? activeSectionGroup.students : sortedAllStudents;
    const activeStudentIdSet = new Set(students.map(s => s.id));
    const studentById = new Map(sortedAllStudents.map(s => [s.id, s]));

    // Single-pass indexing over allRecords: O(R) instead of repeated O(S * R * D) filter/find scans
    const rangeMap = new Map<number, { present: number; late: number; absent: number; leave: number }>();
    const rangeCountByStudent = new Map<number, number>();
    const statusByStudentDate = new Map<number, Map<string, string>>();
    const uniqueDatesSet = new Set<string>();
    const records: Array<{ studentId: number; dateStr: string; status: string }> = [];

    for (const r of allRecords) {
      const dateStr = r.date.toISOString().split('T')[0];

      let counts = rangeMap.get(r.studentId);
      if (!counts) {
        counts = { present: 0, late: 0, absent: 0, leave: 0 };
        rangeMap.set(r.studentId, counts);
      }
      if (r.status === 'present') counts.present++;
      else if (r.status === 'late') counts.late++;
      else if (r.status === 'absent') counts.absent++;
      else if (r.status === 'leave') counts.leave++;

      rangeCountByStudent.set(r.studentId, (rangeCountByStudent.get(r.studentId) || 0) + 1);

      let stuDates = statusByStudentDate.get(r.studentId);
      if (!stuDates) {
        stuDates = new Map<string, string>();
        statusByStudentDate.set(r.studentId, stuDates);
      }
      stuDates.set(dateStr, r.status);

      if (!activeSectionGroup || activeStudentIdSet.has(r.studentId)) {
        uniqueDatesSet.add(dateStr);
        records.push({ studentId: r.studentId, dateStr, status: r.status });
      }
    }

    // Include activity / special day note dates in display columns (display-only; never counted in attendance stats)
    for (const dnDate of dayNoteByDate.keys()) {
      uniqueDatesSet.add(dnDate);
    }

    const uniqueDates = Array.from(uniqueDatesSet).sort();

    // Map overall records from DB groupBy by student_id
    const overallMap = new Map<number, { present: number; late: number; absent: number; leave: number }>();
    overallCountsGrouped.forEach(r => {
      if (!overallMap.has(r.studentId)) {
        overallMap.set(r.studentId, { present: 0, late: 0, absent: 0, leave: 0 });
      }
      const s = overallMap.get(r.studentId)!;
      if (r.status === 'present') s.present += r._count;
      else if (r.status === 'late') s.late += r._count;
      else if (r.status === 'absent') s.absent += r._count;
      else if (r.status === 'leave') s.leave += r._count;
    });

    const computeGroupStats = (targetList: typeof sortedAllStudents) => {
      let percentsSum = 0;
      let groupFCount = 0;
      targetList.forEach(student => {
        const rangeStats = rangeMap.get(student.id);
        const rLate = rangeStats?.late || 0;
        const rAbsent = rangeStats?.absent || 0;
        const rLeave = rangeStats?.leave || 0;

        const rangeConvertedAbsent = rAbsent + Math.floor(rLate / ratioLate) + Math.floor(rLeave / ratioLeave);
        const rangeTotalChecked = rangeCountByStudent.get(student.id) || 0;
        const rangePercent = rangeTotalChecked > 0
          ? Math.max(0, Math.min(100, Math.round(((rangeTotalChecked - rangeConvertedAbsent) / rangeTotalChecked) * 10000) / 100))
          : 100;
        percentsSum += rangePercent;

        const overallStats = overallMap.get(student.id);
        const oLate = overallStats?.late || 0;
        const oAbsent = overallStats?.absent || 0;
        const oLeave = overallStats?.leave || 0;
        const overallConvertedAbsent = oAbsent + Math.floor(oLate / ratioLate) + Math.floor(oLeave / ratioLeave);
        if (overallConvertedAbsent > maxAllowedAbsences) {
          groupFCount++;
        }
      });
      const avg = targetList.length > 0 ? Math.round((percentsSum / targetList.length) * 100) / 100 : 100;
      return { totalPercentsSum: percentsSum, fCount: groupFCount, classAverageInit: avg };
    };

    const { totalPercentsSum, fCount } = computeGroupStats(students);

    const sectionSuffix = activeSectionGroup
      ? `_${activeSectionGroup.shortSheetName.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_')}`
      : '';
    const filenameBase = `attendance_${classroom.name.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_')}${sectionSuffix}`;

    if (fileFormat === 'xlsx') {
      const filename = `${filenameBase}.xlsx`;

      const buildMatrixWorksheet = (titleSuffix: string, targetStudents: typeof sortedAllStudents) => {
        const { fCount: sheetFCount, classAverageInit: sheetAvgInit } = computeGroupStats(targetStudents);

        // Columns: A=รหัสนักเรียน (0), B=ชื่อ-นามสกุล (1), C=ระดับชั้น/ห้อง (2), D..=dates (3..uniqueDates.length+2)
        const firstDateColLetter = 'D';
        const lastDateColLetter = getExcelColumnLetter(uniqueDates.length + 2);

        const colPresentLetter = getExcelColumnLetter(uniqueDates.length + 3);
        const colLateLetter = getExcelColumnLetter(uniqueDates.length + 4);
        const colAbsentLetter = getExcelColumnLetter(uniqueDates.length + 5);
        const colLeaveLetter = getExcelColumnLetter(uniqueDates.length + 6);
        const colRangeConvertedLetter = getExcelColumnLetter(uniqueDates.length + 7);
        const colRangePercentLetter = getExcelColumnLetter(uniqueDates.length + 8);
        const colOverallConvertedLetter = getExcelColumnLetter(uniqueDates.length + 10);
        const colOverallStatusLetter = getExcelColumnLetter(uniqueDates.length + 11);

        const dashboardRows = [
          [`แดชบอร์ดสรุปสถิติเข้าเรียน: ห้องเรียน ${classroom.name}${titleSuffix ? ` (${titleSuffix})` : ''}`, '', '', '', '', ''],
          [`ช่วงวันที่: ${startDate || 'ทั้งหมด'} ถึง ${endDate || 'ปัจจุบัน'}`, '', '', '', '', ''],
          [`จำนวนนักเรียน: ${targetStudents.length} คน`, `จำนวนคาบเรียนที่เช็คชื่อ: ${uniqueDates.length} คาบ`, '', '', '', ''],
          [
            `เปอร์เซ็นต์เข้าเรียนเฉลี่ย:`,
            targetStudents.length > 0
              ? { t: 'n', f: `AVERAGE(${colRangePercentLetter}7:${colRangePercentLetter}${targetStudents.length + 6})`, v: sheetAvgInit }
              : 100,
            `นักเรียนติด ข.ร.:`,
            targetStudents.length > 0
              ? { t: 'n', f: `COUNTIF(${colOverallStatusLetter}7:${colOverallStatusLetter}${targetStudents.length + 6},"หมดสิทธิ์สอบ (ข.ร.)")`, v: sheetFCount }
              : 0,
            '',
            ''
          ],
          ['', '', '', '', '', '']
        ];

        const dateColumnHeaders = uniqueDates.map(d => {
          const dn = dayNoteByDate.get(d);
          return dn ? `${d} (${dn.title})` : d;
        });

        const headers = [
          'รหัสนักเรียน',
          'ชื่อ-นามสกุล',
          'ระดับชั้น/ห้อง',
          ...dateColumnHeaders,
          'มา (ครั้ง)',
          'สาย (ครั้ง)',
          'ขาด (ครั้ง)',
          'ลา (ครั้ง)',
          'เทียบขาดสะสม (ช่วงนี้)',
          'เปอร์เซ็นต์เข้าเรียน (ช่วงนี้)',
          'แผนภูมิความสม่ำเสมอ (0-100%)',
          'เทียบขาดสะสม (ทั้งเทอม)',
          'สถานะ (ทั้งเทอม)'
        ];

        const rows = targetStudents.map((student, idx) => {
          const meta = studentSectionMeta.get(student.id);
          const stuDateMap = statusByStudentDate.get(student.id);
          const rangeStats = rangeMap.get(student.id);
          const rPresent = rangeStats?.present || 0;
          const rLate = rangeStats?.late || 0;
          const rAbsent = rangeStats?.absent || 0;
          const rLeave = rangeStats?.leave || 0;

          const rangeConvertedAbsent = rAbsent + Math.floor(rLate / ratioLate) + Math.floor(rLeave / ratioLeave);
          const rangeTotalChecked = rangeCountByStudent.get(student.id) || 0;
          const rangePercent = rangeTotalChecked > 0
            ? Math.max(0, Math.min(100, Math.round(((rangeTotalChecked - rangeConvertedAbsent) / rangeTotalChecked) * 10000) / 100))
            : 100;

          const overallStats = overallMap.get(student.id);
          const oLate = overallStats?.late || 0;
          const oAbsent = overallStats?.absent || 0;
          const oLeave = overallStats?.leave || 0;
          const overallConvertedAbsent = oAbsent + Math.floor(oLate / ratioLate) + Math.floor(oLeave / ratioLeave);
          const isF = overallConvertedAbsent > maxAllowedAbsences;
          const statusLabel = isF ? 'หมดสิทธิ์สอบ (ข.ร.)' : 'ปกติ';

          type ExcelCell = string | number | { t: string; f?: string; v: unknown };
          const studentRow: ExcelCell[] = [
            student.studentCode || '',
            student.name,
            hasMultipleSections ? (meta?.label || '-') : (meta?.gradeLevel || '-')
          ];

          for (const dateStr of uniqueDates) {
            const st = stuDateMap?.get(dateStr);
            if (st) {
              studentRow.push(THAI_STATUS_SHORT[st] ?? '-');
            } else {
              const dn = dayNoteByDate.get(dateStr);
              studentRow.push(dn ? (DAY_NOTE_SHORT_LABEL[dn.type] ?? 'กิจกรรม') : '-');
            }
          }

          if (uniqueDates.length > 0) {
            const R = idx + 7;
            studentRow.push(
              { t: 'n', f: `COUNTIF(${firstDateColLetter}${R}:${lastDateColLetter}${R},"มา")`, v: rPresent },
              { t: 'n', f: `COUNTIF(${firstDateColLetter}${R}:${lastDateColLetter}${R},"สาย")`, v: rLate },
              { t: 'n', f: `COUNTIF(${firstDateColLetter}${R}:${lastDateColLetter}${R},"ขาด")`, v: rAbsent },
              { t: 'n', f: `COUNTIF(${firstDateColLetter}${R}:${lastDateColLetter}${R},"ลา")`, v: rLeave },
              { t: 'n', f: `${colAbsentLetter}${R}+INT(${colLateLetter}${R}/${ratioLate})+INT(${colLeaveLetter}${R}/${ratioLeave})`, v: rangeConvertedAbsent },
              { t: 'n', f: `IF((${colPresentLetter}${R}+${colLateLetter}${R}+${colAbsentLetter}${R}+${colLeaveLetter}${R})>0,ROUND(((${colPresentLetter}${R}+${colLateLetter}${R}+${colAbsentLetter}${R}+${colLeaveLetter}${R})-${colRangeConvertedLetter}${R})/(${colPresentLetter}${R}+${colLateLetter}${R}+${colAbsentLetter}${R}+${colLeaveLetter}${R})*100,2),100)`, v: rangePercent },
              { t: 's', f: `REPT("🟢",ROUND(${colRangePercentLetter}${R}/10,0))&REPT("🔴",10-ROUND(${colRangePercentLetter}${R}/10,0))`, v: '🟢'.repeat(Math.round(rangePercent / 10)) + '🔴'.repeat(10 - Math.round(rangePercent / 10)) },
              { t: 'n', v: overallConvertedAbsent },
              { t: 's', f: `IF(${colOverallConvertedLetter}${R}>${maxAllowedAbsences},"หมดสิทธิ์สอบ (ข.ร.)","ปกติ")`, v: statusLabel }
            );
          } else {
            studentRow.push(0, 0, 0, 0, 0, 100, '🟢🟢🟢🟢🟢🟢🟢🟢🟢🟢', overallConvertedAbsent, statusLabel);
          }

          return studentRow;
        });

        const ws = XLSX.utils.aoa_to_sheet([...dashboardRows, headers, ...rows]);
        ws['!merges'] = [
          { s: { r: 0, c: 0 }, e: { r: 0, c: 5 } },
          { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } }
        ];

        const wsColWidths = headers.map(h => ({ wch: Math.max(h.length * 2, 10) }));
        wsColWidths[0] = { wch: 15 };
        wsColWidths[1] = { wch: 25 };
        wsColWidths[2] = { wch: 18 };
        wsColWidths[uniqueDates.length + 9] = { wch: 22 };
        ws['!cols'] = wsColWidths;

        return ws;
      };

      const wb = XLSX.utils.book_new();

      // Main summary/matrix sheet
      const mainSheetName = activeSectionGroup
        ? activeSectionGroup.shortSheetName
        : 'ตารางสรุปเข้าเรียน';
      const wsMain = buildMatrixWorksheet(activeSectionGroup?.fullLabel || '', students);
      XLSX.utils.book_append_sheet(wb, wsMain, mainSheetName);

      // Separate sheets per sub-room when classroom has multiple sections and exporting all
      if (splitSheets && hasMultipleSections && !activeSectionGroup) {
        for (const grp of sectionGroups) {
          const wsGroup = buildMatrixWorksheet(grp.fullLabel, grp.students);
          XLSX.utils.book_append_sheet(wb, wsGroup, grp.shortSheetName);
        }
      }

      // Detailed sheet
      const detailedHeaders = ['รหัสนักเรียน', 'ชื่อ-นามสกุล', 'ระดับชั้น/ห้อง', 'สาขาวิชา', 'วันที่', 'สถานะ'];
      const detailedRows = records.map(r => {
        const student = studentById.get(r.studentId);
        const meta = student ? studentSectionMeta.get(student.id) : undefined;
        return [
          student?.studentCode || '',
          student?.name || '',
          meta?.gradeLevel || '-',
          meta?.branch || '-',
          r.dateStr,
          THAI_STATUS_FULL[r.status] ?? r.status
        ];
      });

      const wsDetailed = XLSX.utils.aoa_to_sheet([detailedHeaders, ...detailedRows]);
      wsDetailed['!cols'] = [
        { wch: 15 },
        { wch: 25 },
        { wch: 16 },
        { wch: 20 },
        { wch: 15 },
        { wch: 15 }
      ];
      XLSX.utils.book_append_sheet(wb, wsDetailed, 'ประวัติแบบละเอียด');

      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      return new NextResponse(buffer, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        },
      });
    } else if (fileFormat === 'json') {
      const summaryList = students.map((s, idx) => {
        const meta = studentSectionMeta.get(s.id);
        const stuDateMap = statusByStudentDate.get(s.id);
        const rangeStats = rangeMap.get(s.id);
        const rPresent = rangeStats?.present || 0;
        const rLate = rangeStats?.late || 0;
        const rAbsent = rangeStats?.absent || 0;
        const rLeave = rangeStats?.leave || 0;
        const rangeConvertedAbsent = rAbsent + Math.floor(rLate / ratioLate) + Math.floor(rLeave / ratioLeave);
        const rangeTotalChecked = rangeCountByStudent.get(s.id) || 0;
        const rangePercent = rangeTotalChecked > 0
          ? Math.max(0, Math.min(100, Math.round(((rangeTotalChecked - rangeConvertedAbsent) / rangeTotalChecked) * 10000) / 100))
          : 100;
        const overallStats = overallMap.get(s.id);
        const oLate = overallStats?.late || 0;
        const oAbsent = overallStats?.absent || 0;
        const oLeave = overallStats?.leave || 0;
        const overallConvertedAbsent = oAbsent + Math.floor(oLate / ratioLate) + Math.floor(oLeave / ratioLeave);
        const isF = overallConvertedAbsent > maxAllowedAbsences;

        const dateStatusMap: Record<string, string> = {};
        for (const d of uniqueDates) {
          const st = stuDateMap?.get(d);
          if (st) {
            dateStatusMap[d] = THAI_STATUS_SHORT[st] ?? '-';
          } else {
            const dn = dayNoteByDate.get(d);
            dateStatusMap[d] = dn ? (DAY_NOTE_SHORT_LABEL[dn.type] ?? 'กิจกรรม') : '-';
          }
        }

        return {
          no: idx + 1,
          id: s.id,
          student_code: s.studentCode || '',
          name: s.name,
          grade_level: meta?.gradeLevel || '',
          branch: meta?.branch || '',
          section_key: meta?.key || '__unassigned__',
          section_label: meta?.label || 'ไม่ระบุห้องย่อย',
          present: rPresent,
          late: rLate,
          absent: rAbsent,
          leave: rLeave,
          converted_absent: rangeConvertedAbsent,
          attendance_percent: rangePercent,
          overall_converted_absent: overallConvertedAbsent,
          status: isF ? 'หมดสิทธิ์สอบ (ข.ร.)' : rangePercent < minAttPercent ? 'เฝ้าระวัง' : 'ปกติ',
          is_f: isF,
          date_records: dateStatusMap,
        };
      });

      const detailedList = records.map((r, idx) => {
        const student = studentById.get(r.studentId);
        const meta = student ? studentSectionMeta.get(student.id) : undefined;
        return {
          no: idx + 1,
          student_code: student?.studentCode || '',
          name: student?.name || '',
          grade_level: meta?.gradeLevel || '',
          branch: meta?.branch || '',
          section_key: meta?.key || '__unassigned__',
          section_label: meta?.label || 'ไม่ระบุห้องย่อย',
          date: r.dateStr,
          status: THAI_STATUS_FULL[r.status] ?? r.status,
        };
      });

      return NextResponse.json({
        data: {
          classroom: {
            id: classroom.id,
            name: classroom.name,
            totalClasses,
            maxAllowedAbsences,
            minAttPercent,
            ratioLate,
            ratioLeave,
          },
          hasMultipleSections,
          sharedBranch,
          sections: sectionGroups.map(g => ({
            key: g.key,
            label: g.label,
            fullLabel: g.fullLabel,
            shortSheetName: g.shortSheetName,
            branch: g.branch,
            gradeLevel: g.gradeLevel,
            isUnassigned: g.isUnassigned,
            count: g.students.length,
          })),
          uniqueDates,
          dayNotes: Object.fromEntries(
            Array.from(dayNoteByDate.entries()).map(([k, v]) => [
              k,
              {
                id: v.id,
                date: v.date,
                type: v.type,
                title: v.title,
                note: v.note,
                scope: v.scope,
              },
            ])
          ),
          summaryStats: {
            totalStudents: students.length,
            recordsCount: records.length,
            datesCount: uniqueDates.length,
            fCount,
            avgPercent: (totalPercentsSum / (students.length || 1)).toFixed(1),
          },
          summaryList,
          detailedList,
        }
      });
    } else {
      // Fallback: CSV
      const filename = `${filenameBase}.csv`;
      const BOM = '\uFEFF';
      const csvHeaders = ['รหัสนักเรียน', 'ชื่อ-นามสกุล', 'ระดับชั้น/ห้อง', 'สาขาวิชา', 'วันที่', 'สถานะ'];
      const csvRows = records.map(r => {
        const student = studentById.get(r.studentId);
        const meta = student ? studentSectionMeta.get(student.id) : undefined;
        return [
          student?.studentCode || '',
          student?.name || '',
          meta?.gradeLevel || '',
          meta?.branch || '',
          r.dateStr,
          THAI_STATUS_FULL[r.status] ?? r.status
        ];
      });

      const sanitizeCsvCell = (value: unknown): string => {
        let str = String(value ?? '');
        if (/^[=+\-@\t\r]/.test(str)) {
          str = `'${str}`;
        }
        return `"${str.replace(/"/g, '""')}"`;
      };

      const formattedHeaders = csvHeaders.map(sanitizeCsvCell).join(',');
      const formattedRows = csvRows.map(row =>
        row.map(sanitizeCsvCell).join(',')
      ).join('\n');

      return new NextResponse(BOM + formattedHeaders + '\n' + formattedRows, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        },
      });
    }
  } catch (error) {
    if (error instanceof AuthError) return handleAuthError();
    console.error('Attendance Export error:', error);
    return NextResponse.json({ message: 'Failed to export' }, { status: 500 });
  }
}
