'use client';

export function DashboardSkeleton() {
  return (
    <div className="space-y-7 pb-10 animate-fade-in-up" aria-busy="true" aria-label="กำลังโหลดข้อมูลแดชบอร์ด">
      {/* 1. Hero Skeleton */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-900/90 via-indigo-800/90 to-purple-950/90 p-6 sm:p-8 lg:p-10 border border-white/10 min-h-[260px] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-3.5 max-w-2xl w-full">
          <div className="skeleton h-7 w-64 rounded-full" />
          <div className="skeleton h-10 w-80 rounded-2xl" />
          <div className="skeleton h-5 w-full max-w-lg rounded-xl" />
          <div className="flex flex-wrap gap-2 pt-1">
            <div className="skeleton h-8 w-32 rounded-xl" />
            <div className="skeleton h-8 w-36 rounded-xl" />
            <div className="skeleton h-8 w-28 rounded-xl" />
          </div>
        </div>
        <div className="flex flex-wrap sm:flex-col lg:flex-row gap-2.5 w-full sm:w-auto shrink-0">
          <div className="skeleton h-10 w-28 rounded-xl" />
          <div className="skeleton h-10 w-28 rounded-xl" />
          <div className="skeleton h-10 w-32 rounded-xl" />
        </div>
      </div>

      {/* 2. Metric Bento Cards Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="glass p-6 rounded-3xl min-h-[148px] flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <div className="skeleton w-12 h-12 rounded-2xl" />
              <div className="skeleton w-14 h-5 rounded-full" />
            </div>
            <div className="space-y-2 mt-4">
              <div className="skeleton h-3 w-20 rounded" />
              <div className="skeleton h-8 w-24 rounded-lg" />
              <div className="skeleton h-3 w-36 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* 3. Today's Schedule Skeleton */}
      <div className="glass p-6 sm:p-7 rounded-3xl border border-indigo-100/60 dark:border-slate-800">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="skeleton w-11 h-11 rounded-2xl" />
            <div className="space-y-1.5">
              <div className="skeleton h-5 w-44 rounded-lg" />
              <div className="skeleton h-3 w-56 rounded" />
            </div>
          </div>
          <div className="skeleton h-4 w-32 rounded" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="p-4 rounded-2xl border border-indigo-100/60 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 min-h-[160px] flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <div className="skeleton h-5 w-20 rounded-lg" />
                  <div className="skeleton h-4 w-24 rounded" />
                </div>
                <div className="skeleton h-4 w-32 rounded mt-2" />
                <div className="skeleton h-5 w-48 rounded" />
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <div className="skeleton h-6 w-20 rounded-xl" />
                <div className="skeleton h-7 w-24 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Action Center Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass p-6 rounded-3xl min-h-[310px] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="skeleton w-10 h-10 rounded-2xl" />
              <div className="space-y-1.5">
                <div className="skeleton h-5 w-32 rounded-lg" />
                <div className="skeleton h-3 w-40 rounded" />
              </div>
            </div>
            <div className="space-y-2.5">
              <div className="skeleton h-14 w-full rounded-2xl" />
              <div className="skeleton h-14 w-full rounded-2xl" />
            </div>
          </div>
          <div className="skeleton h-8 w-full rounded-xl mt-4" />
        </div>

        <div className="glass p-6 rounded-3xl min-h-[310px] flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="skeleton w-10 h-10 rounded-2xl" />
              <div className="space-y-1.5">
                <div className="skeleton h-5 w-36 rounded-lg" />
                <div className="skeleton h-3 w-44 rounded" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="skeleton h-8 w-full rounded-xl mb-2" />
              <div className="skeleton h-12 w-full rounded-xl" />
              <div className="skeleton h-12 w-full rounded-xl" />
            </div>
          </div>
          <div className="skeleton h-8 w-full rounded-xl mt-4" />
        </div>
      </div>

      {/* 5. Quick Actions Skeleton */}
      <div className="glass p-6 sm:p-7 rounded-3xl min-h-[140px]">
        <div className="flex items-center gap-3 mb-5">
          <div className="skeleton w-10 h-10 rounded-2xl" />
          <div className="space-y-1.5">
            <div className="skeleton h-5 w-28 rounded-lg" />
            <div className="skeleton h-3 w-36 rounded" />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton h-16 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
