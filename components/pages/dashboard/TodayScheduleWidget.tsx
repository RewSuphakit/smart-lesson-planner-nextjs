'use client';

import Link from 'next/link';
import { Calendar, Clock, CheckCircle2, ChevronRight, CheckSquare, Award } from 'lucide-react';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { DashboardData, entryTypeConfig } from './types';

interface TodayScheduleWidgetProps {
  todaySchedule?: DashboardData['todaySchedule'];
  todayClassesCount: number;
  isSemesterEnded: boolean;
}

export function TodayScheduleWidget({
  todaySchedule,
  todayClassesCount,
  isSemesterEnded,
}: TodayScheduleWidgetProps) {
  return (
    <section
      aria-label="ตารางสอนประจำวันนี้"
      className="glass p-6 sm:p-7 rounded-3xl border border-indigo-100/60 dark:border-slate-800 shadow-xs hover:shadow-md transition-all duration-300"
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100/80 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-xs transition-transform duration-300 hover:scale-105">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                ตารางสอนประจำวันนี้
              </h2>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100/80 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                {format(new Date(), 'EEEE', { locale: th })}
              </span>
              {todayClassesCount > 0 && (
                <span className="hidden sm:inline-block text-xs font-medium text-slate-600 dark:text-slate-400">
                  ({todayClassesCount} คาบ)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              รายการคาบเรียนตามตารางสอนสำหรับวันนี้ พร้อมสถานะการเช็คชื่อ
            </p>
          </div>
        </div>

        <Link
          href="/schedule"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 px-3 py-1.5 rounded-xl hover:bg-indigo-50/80 dark:hover:bg-slate-800 transition-all duration-200 group"
        >
          <span>ดูตารางสอนเต็มสัปดาห์</span>
          <ChevronRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      </div>

      {todaySchedule && todaySchedule.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {todaySchedule.map((entry, idx) => {
            const typeInfo = entryTypeConfig[entry.entry_type] || entryTypeConfig.lecture;
            return (
              <div
                key={entry.id || idx}
                className={`p-4 rounded-2xl border transition-all duration-300 hover:shadow-lg flex flex-col justify-between group relative overflow-hidden ${entry.is_attendance_checked
                    ? 'bg-gradient-to-br from-white via-white to-emerald-50/30 dark:from-slate-900/90 dark:via-slate-900/90 dark:to-emerald-950/30 border-emerald-200/90 dark:border-emerald-800/60 shadow-emerald-500/5'
                    : 'bg-white/95 dark:bg-slate-900/90 border-indigo-100/90 dark:border-slate-800 shadow-indigo-500/5 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
              >
                <div className={`absolute top-0 left-0 bottom-0 w-1.5 ${entry.is_attendance_checked ? 'bg-emerald-500' : 'bg-indigo-500'}`} />

                <div className="space-y-3 pl-1.5">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold">
                      <Clock className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                      <span>คาบที่ {entry.start_period === entry.end_period ? entry.start_period : `${entry.start_period}-${entry.end_period}`}</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      {entry.start_time} - {entry.end_time} น.
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center gap-2 mb-1.5">
                      {entry.subject_code && (
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800/60">
                          {entry.subject_code}
                        </span>
                      )}
                      <span className={`text-[0.68rem] font-bold px-2 py-0.5 rounded-full border ${typeInfo.badge}`}>
                        {typeInfo.label}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 line-clamp-1 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" title={entry.subject_name}>
                      {entry.subject_name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                      <span>🏫 {entry.room ? `ห้อง ${entry.room}` : 'ไม่ระบุห้อง'}</span>
                      {entry.group_name && <span>• 👥 {entry.group_name}</span>}
                      {entry.classroom_name && <span>• {entry.classroom_name}</span>}
                    </p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between pl-1.5">
                  {entry.is_attendance_checked ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>เช็คชื่อแล้ว</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-3 py-1 rounded-xl border border-amber-200/80 dark:border-amber-800/60">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                      <span>รอเช็คชื่อ</span>
                    </div>
                  )}

                  {entry.classroom_id ? (
                    <Link
                      href={`/attendance?classroom_id=${entry.classroom_id}`}
                      className={`inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-xl transition-all duration-200 ${entry.is_attendance_checked
                          ? 'text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-transparent hover:border-indigo-200 dark:hover:border-slate-700'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm shadow-indigo-600/20 hover:shadow-indigo-600/30 hover:scale-[1.02]'
                        }`}
                    >
                      <span>{entry.is_attendance_checked ? 'ดูข้อมูล' : 'เช็คชื่อทันที'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  ) : (
                    <span className="text-[0.7rem] text-slate-500 dark:text-slate-400">ยังไม่ผูกห้องเรียน</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : isSemesterEnded ? (
        <div className="text-center py-10 px-6 bg-gradient-to-br from-indigo-50/70 via-white to-purple-50/70 dark:from-slate-900/90 dark:via-slate-900/90 dark:to-indigo-950/40 rounded-2xl border border-indigo-100/90 dark:border-slate-800 shadow-xs min-h-[190px] flex flex-col items-center justify-center">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-gradient-to-br from-emerald-400 via-teal-500 to-indigo-600 text-white shadow-md shadow-emerald-500/20 flex items-center justify-center mb-3 text-3xl animate-float">
            🎓
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold mb-2 border border-emerald-200 dark:border-emerald-800/70 shadow-2xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>สิ้นสุดการเรียนการสอนประจำภาคเรียนนี้แล้ว</span>
          </div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-slate-100">
            ยินดีด้วยครับคุณครู การสอนตามตารางเสร็จสิ้นสมบูรณ์แล้ว 🎉
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-lg mx-auto leading-relaxed">
            ขณะนี้สิ้นสุดช่วงเวลาการสอนตามตารางของภาคเรียนเรียบร้อยแล้ว คุณครูสามารถใช้เวลานี้ในการตรวจสอบคะแนนเก็บ บันทึกคะแนนจิตพิสัย และดำเนินการตัดเกรดเพื่อออกรายงานผลการเรียนครับ
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/grades"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0"
            >
              <Award className="w-4 h-4" />
              <span>ไปที่ระบบตัดเกรด & ประเมินผล</span>
            </Link>
            <Link
              href="/scores"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-700 text-xs font-bold transition-all shadow-xs hover:shadow-sm hover:-translate-y-0.5 active:translate-y-0"
            >
              <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>ตรวจสอบคะแนนเก็บ</span>
            </Link>
            <Link
              href="/schedule"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all hover:-translate-y-0.5 active:translate-y-0 border border-transparent dark:border-slate-700"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>ดูตารางสอนภาพรวม</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="text-center py-10 px-4 bg-gradient-to-br from-indigo-50/50 via-white to-purple-50/50 dark:from-slate-900/90 dark:via-slate-900/90 dark:to-indigo-950/40 rounded-2xl border border-indigo-100/70 dark:border-slate-800 min-h-[180px] flex flex-col items-center justify-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white dark:bg-slate-800 shadow-sm border border-indigo-100 dark:border-slate-700 flex items-center justify-center mb-3 text-2xl animate-float">
            ☕
          </div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">วันนี้ไม่มีคาบสอนตามตาราง</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-sm mx-auto">
            คุณครูสามารถใช้เวลานี้ในการเตรียมแผนการสอน บันทึกคะแนนจิตพิสัย หรือตรวจเช็คงานของนักเรียนได้ครับ
          </p>
          <div className="mt-4">
            <Link
              href="/schedule"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-700 text-xs font-bold transition-all shadow-xs hover:shadow-sm"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>จัดการตารางสอนประจำสัปดาห์</span>
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
