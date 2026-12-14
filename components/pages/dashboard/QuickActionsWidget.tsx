'use client';

import Link from 'next/link';
import {
  CheckCircle2, ChevronRight, Smile, CheckSquare, Award, Layers, Compass,
} from 'lucide-react';

export function QuickActionsWidget() {
  return (
    <section
      aria-label="ทางลัดระบบงาน"
      className="glass p-6 sm:p-7 rounded-3xl border border-indigo-100/60 dark:border-slate-800 shadow-xs hover:shadow-md transition-all duration-300"
    >
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100/80 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-xs">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
              ทางลัดระบบงาน
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">เข้าถึงเครื่องมือหลักได้อย่างรวดเร็ว</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
        <Link
          href="/semesters"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-indigo-100/60 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700/60 hover:bg-indigo-50/30 dark:hover:bg-slate-800/50 transition-all duration-200 group shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-950/70 dark:to-purple-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100 dark:border-indigo-800/50 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors truncate">ภาคเรียน & ปีการศึกษา</p>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400 truncate">จัดการเทอมและปีการศึกษา</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
        </Link>

        <Link
          href="/attendance"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-indigo-100/60 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700/60 hover:bg-emerald-50/30 dark:hover:bg-slate-800/50 transition-all duration-200 group shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-sm font-bold border border-emerald-100 dark:border-emerald-800/50 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors truncate">ระบบเช็คชื่อ</p>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400 truncate">บันทึกเวลาเรียน ขาด ลา มา สาย</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
        </Link>

        <Link
          href="/scores"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-indigo-100/60 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700/60 hover:bg-indigo-50/30 dark:hover:bg-slate-800/50 transition-all duration-200 group shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center border border-indigo-100 dark:border-indigo-800/50 shrink-0">
              <CheckSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors truncate">คะแนนเก็บรายสัปดาห์</p>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400 truncate">บันทึกคะแนนเก็บและแบบทดสอบ</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
        </Link>

        <Link
          href="/affective"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-indigo-100/60 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700/60 hover:bg-amber-50/30 dark:hover:bg-slate-800/50 transition-all duration-200 group shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-100 dark:border-amber-800/50 shrink-0">
              <Smile className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors truncate">คะแนนจิตพิสัย</p>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400 truncate">ประเมินพฤติกรรมและการมีส่วนร่วม</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
        </Link>

        <Link
          href="/grades"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-indigo-100/60 dark:border-slate-800 hover:border-purple-300 dark:hover:border-purple-700/60 hover:bg-purple-50/30 dark:hover:bg-slate-800/50 transition-all duration-200 group shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-100 dark:border-purple-800/50 shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 group-hover:text-purple-700 dark:group-hover:text-purple-300 transition-colors truncate">ตัดเกรด & ประเมินผล</p>
              <p className="text-[0.68rem] text-slate-500 dark:text-slate-400 truncate">คำนวณเกรดเฉลี่ยและส่งออกรายงาน</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-purple-600 dark:group-hover:text-purple-400 group-hover:translate-x-0.5 transition-all shrink-0 ml-1" />
        </Link>
      </div>
    </section>
  );
}
