'use client';

export function AttendanceSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="กำลังโหลดข้อมูลการเช็คชื่อ">
      {/* Date Control Panel Skeleton */}
      <div className="glass dark:bg-slate-900/85 p-4 sm:p-5 rounded-3xl border border-indigo-100/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 shadow-xl shadow-indigo-100/20 dark:shadow-black/40">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5">
          <div className="flex items-center gap-2 bg-slate-100/80 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200/70 dark:border-slate-700 w-64 h-12">
            <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-700"></div>
            <div className="h-4 flex-1 bg-slate-200 dark:bg-slate-700 rounded-lg mx-2"></div>
            <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-700"></div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-32 bg-slate-200 dark:bg-slate-800 rounded-2xl"></div>
            <div className="h-9 w-32 bg-slate-200 dark:bg-slate-800 rounded-2xl"></div>
          </div>
        </div>
      </div>

      {/* 5 Dynamic Counters Cards Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {[
          { label: 'มาเรียน', color: 'bg-emerald-100 dark:bg-emerald-950/40' },
          { label: 'สาย', color: 'bg-amber-100 dark:bg-amber-950/40' },
          { label: 'ขาด', color: 'bg-rose-100 dark:bg-rose-950/40' },
          { label: 'ลา', color: 'bg-blue-100 dark:bg-blue-950/40' },
          { label: 'บันทึกผลแล้ว', color: 'bg-purple-100 dark:bg-purple-950/40' },
        ].map((card, i) => (
          <div
            key={i}
            className="glass dark:bg-slate-900/90 p-4 rounded-3xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between shadow-xs"
          >
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-400 dark:text-slate-500">{card.label}</p>
              <div className="h-7 w-12 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
              <span className="text-[11px] text-slate-300 dark:text-slate-600 font-semibold">คน</span>
            </div>
            <div className={`w-11 h-11 rounded-2xl ${card.color} shrink-0`}></div>
          </div>
        ))}
      </div>

      {/* Student List Skeleton */}
      <div className="glass dark:bg-slate-900/90 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 bg-white dark:bg-slate-900 shadow-xl shadow-indigo-100/20 dark:shadow-black/40">
        <div className="h-11 w-full bg-slate-100 dark:bg-slate-800 rounded-2xl mb-4"></div>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-slate-200 dark:bg-slate-700 shrink-0"></div>
              <div className="space-y-1.5">
                <div className="h-4 w-36 bg-slate-200 dark:bg-slate-700 rounded-lg"></div>
                <div className="h-3 w-24 bg-slate-200 dark:bg-slate-700 rounded"></div>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center">
              {[1, 2, 3, 4].map((b) => (
                <div key={b} className="w-12 h-9 rounded-xl bg-slate-200 dark:bg-slate-700"></div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
