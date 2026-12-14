'use client';

import Link from 'next/link';
import {
  AlertTriangle, CheckCircle2, Search, ArrowRight, BellRing, ChevronRight, X,
} from 'lucide-react';
import UserAvatar from '@/components/UserAvatar';
import { DashboardData } from './types';

interface ActionCenterWidgetProps {
  pendingTasks?: DashboardData['pendingTasks'];
  pendingTasksCount: number;
  isSemesterEnded: boolean;
  atRiskCount: number;
  fRiskCount: number;
  warningRiskCount: number;
  filteredRiskStudents: NonNullable<DashboardData['atRiskStudents']>;
  riskFilter: 'all' | 'attendance_f' | 'attendance_warning';
  setRiskFilter: (val: 'all' | 'attendance_f' | 'attendance_warning') => void;
  searchRisk: string;
  setSearchRisk: (val: string) => void;
}

export function ActionCenterWidget({
  pendingTasks,
  pendingTasksCount,
  isSemesterEnded,
  atRiskCount,
  fRiskCount,
  warningRiskCount,
  filteredRiskStudents,
  riskFilter,
  setRiskFilter,
  searchRisk,
  setSearchRisk,
}: ActionCenterWidgetProps) {
  return (
    <section
      aria-label="ศูนย์การแจ้งเตือนและนักเรียนกลุ่มเสี่ยง"
      className="grid grid-cols-1 lg:grid-cols-2 gap-6"
    >
      {/* Card 1: Pending Tasks */}
      <div className="glass p-6 rounded-3xl border border-indigo-100/60 dark:border-slate-800 shadow-xs flex flex-col justify-between hover:shadow-md transition-all duration-300">
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shadow-xs">
                <BellRing className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  งานที่ต้องทำวันนี้
                  {pendingTasksCount > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                      {pendingTasksCount}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">การเช็คชื่อและงานที่ยังค้างอยู่ในระบบ</p>
              </div>
            </div>
          </div>

          <div className="min-h-[220px]">
            {pendingTasks && pendingTasks.length > 0 ? (
              <div className="space-y-2.5">
                {pendingTasks.map((task, i) => (
                  <Link
                    key={i}
                    href={task.link}
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 hover:border-amber-300 dark:hover:border-amber-700/60 transition-all duration-200 group shadow-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0 animate-pulse" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-amber-900 dark:text-amber-200 group-hover:text-amber-950 dark:group-hover:text-amber-100 truncate">
                          {task.message}
                        </p>
                        <p className="text-[0.68rem] text-amber-700 dark:text-amber-400">คลิกเพื่อดำเนินการทันที</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-bold text-amber-800 dark:text-amber-300 group-hover:translate-x-1 transition-transform shrink-0 ml-2">
                      <span>ทำเลย</span>
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 px-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-100 dark:border-emerald-900/40 min-h-[220px] flex flex-col items-center justify-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2 shadow-xs">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">ไม่มีงานค้างในวันนี้ 🎉</p>
                <p className="text-[0.72rem] text-emerald-700 dark:text-emerald-400 mt-1 max-w-xs">
                  {isSemesterEnded
                    ? 'คุณครูได้ตรวจสอบการเช็คชื่อและทำงานเรียบร้อยตลอดทั้งภาคเรียนแล้วครับ'
                    : 'คุณครูเช็คชื่อและทำงานเรียบร้อยครบทุกรายการแล้วครับ'}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <Link
            href="/attendance"
            className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/80 dark:hover:bg-slate-800/80 transition-all"
          >
            <span>เปิดหน้าระบบเช็คชื่อทั้งหมด</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Card 2: At-Risk Students Early Warning */}
      <div className="glass p-6 rounded-3xl border border-indigo-100/60 dark:border-slate-800 shadow-xs flex flex-col justify-between hover:shadow-md transition-all duration-300">
        <div>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 text-rose-700 dark:text-rose-400 flex items-center justify-center shadow-xs">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  นักเรียนกลุ่มเฝ้าระวัง
                  {atRiskCount > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                      {atRiskCount} คน
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">เวลาเรียนไม่ถึงเกณฑ์ หรือ เสี่ยงหมดสิทธิ์สอบ</p>
              </div>
            </div>
          </div>

          {atRiskCount > 0 && (
            <div className="space-y-2.5 mb-3">
              <div className="flex items-center gap-1.5 p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
                <button
                  onClick={() => setRiskFilter('all')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${riskFilter === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                >
                  ทั้งหมด ({atRiskCount})
                </button>
                <button
                  onClick={() => setRiskFilter('attendance_f')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${riskFilter === 'attendance_f'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                    }`}
                >
                  หมดสิทธิ์ ({fRiskCount})
                </button>
                <button
                  onClick={() => setRiskFilter('attendance_warning')}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${riskFilter === 'attendance_warning'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                    }`}
                >
                  เสี่ยง ({warningRiskCount})
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={searchRisk}
                  onChange={(e) => setSearchRisk(e.target.value)}
                  placeholder="ค้นหาชื่อนักเรียน หรือห้องเรียน..."
                  className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-400 focus:bg-white dark:focus:bg-slate-800 transition-all"
                />
                {searchRisk && (
                  <button
                    onClick={() => setSearchRisk('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="min-h-[220px] max-h-[220px] overflow-y-auto pr-1">
            {filteredRiskStudents.length > 0 ? (
              <div className="space-y-2">
                {filteredRiskStudents.map((student, i) => {
                  const isF = student.type === 'attendance_f';
                  return (
                    <div
                      key={i}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-all duration-200 hover:shadow-xs ${isF
                          ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-900/50 hover:bg-rose-100/70 dark:hover:bg-rose-950/50'
                          : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-900/50 hover:bg-amber-100/70 dark:hover:bg-amber-950/50'
                        }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          avatar={student.avatar}
                          name={student.student_name}
                          userId={student.student_id}
                          size="sm"
                          className="rounded-xl border border-indigo-200 dark:border-slate-700 shadow-xs shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {student.student_name}
                            {student.student_code && (
                              <span className="ml-1 text-[0.68rem] text-slate-500 dark:text-slate-400 font-normal">
                                ({student.student_code})
                              </span>
                            )}
                          </p>
                          <p className="text-[0.68rem] text-slate-600 dark:text-slate-400 truncate">
                            {student.classroom_name} • <span className={`font-semibold ${isF ? 'text-rose-700 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>{student.reason}</span>
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        <span className={`text-[0.65rem] font-bold px-2 py-0.5 rounded-full ${isF ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'}`}>
                          {isF ? 'หมดสิทธิ์สอบ' : 'เตือน'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : atRiskCount > 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                <Search className="w-5 h-5 text-slate-300 dark:text-slate-600 mb-1" />
                <span>ไม่พบนักเรียนตามคำค้นหา</span>
              </div>
            ) : (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2 shadow-xs">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">ยอดเยี่ยมมาก! ไม่มีนักเรียนกลุ่มเสี่ยง</p>
                <p className="text-[0.72rem] text-emerald-700 dark:text-emerald-400 mt-1 max-w-xs">
                  นักเรียนทุกคนมีเวลาเรียนครบถ้วนตามเกณฑ์ที่กำหนด
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <Link
            href="/grades"
            className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/80 dark:hover:bg-slate-800/80 transition-all"
          >
            <span>ดูรายงานผลการเรียนและการตัดเกรด</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
