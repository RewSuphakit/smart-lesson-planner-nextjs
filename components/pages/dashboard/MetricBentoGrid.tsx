'use client';

import Link from 'next/link';
import { Presentation, Users, Clock, CheckCircle2, ArrowUpRight } from 'lucide-react';

interface MetricBentoGridProps {
  totalClassrooms: number;
  totalStudents: number;
  isSemesterEnded: boolean;
  todayClassesCount: number;
  checkedClassesCount: number;
  totalWeeklyHours: number;
  attendancePercent: number;
}

export function MetricBentoGrid({
  totalClassrooms,
  totalStudents,
  isSemesterEnded,
  todayClassesCount,
  checkedClassesCount,
  totalWeeklyHours,
  attendancePercent,
}: MetricBentoGridProps) {
  const metricCards = [
    {
      title: 'ห้องเรียนทั้งหมด',
      value: totalClassrooms,
      unit: 'ห้อง',
      subtitle: 'จัดการกลุ่มเรียน & รายวิชา',
      icon: Presentation,
      iconBg: 'bg-indigo-50/90 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-800/60',
      accent: '#6366f1',
      link: '/classrooms',
      badgeText: isSemesterEnded ? 'ครบภาคเรียน' : 'เปิดใช้งาน',
      badgeColor: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/60 dark:border-indigo-800/60',
    },
    {
      title: 'นักเรียนในระบบ',
      value: totalStudents,
      unit: 'คน',
      subtitle: 'บันทึกเวลาเรียน & ผลการเรียน',
      icon: Users,
      iconBg: 'bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/60',
      accent: '#10b981',
      link: '/students',
      badgeText: 'ข้อมูลล่าสุด',
      badgeColor: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/60 dark:border-emerald-800/60',
    },
    {
      title: 'คาบสอนวันนี้',
      value: todayClassesCount,
      unit: 'คาบ',
      subtitle: isSemesterEnded
        ? 'สิ้นสุดการสอนประจำภาคเรียนแล้ว'
        : `ภาระงานสอนรวม ${totalWeeklyHours} ชม./สัปดาห์`,
      icon: Clock,
      iconBg: 'bg-amber-50/90 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-800/60',
      accent: '#f59e0b',
      link: '/schedule',
      badgeText: isSemesterEnded ? 'สิ้นสุดภาคเรียน' : (todayClassesCount > 0 ? 'มีตารางสอน' : 'ไม่มีสอน'),
      badgeColor: isSemesterEnded
        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/60 dark:border-emerald-800/60'
        : (todayClassesCount > 0 ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200/60 dark:border-amber-800/60' : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'),
    },
    {
      title: 'เช็คชื่อวันนี้',
      value: isSemesterEnded ? 'เรียบร้อย' : (todayClassesCount > 0 ? `${checkedClassesCount}/${todayClassesCount}` : 'เรียบร้อย'),
      unit: isSemesterEnded || todayClassesCount === 0 ? '🎉' : 'ห้อง',
      subtitle: isSemesterEnded
        ? 'สิ้นสุดการเช็คชื่อของภาคเรียนนี้แล้ว'
        : (todayClassesCount > 0 && checkedClassesCount === todayClassesCount
          ? 'เช็คชื่อครบถ้วนทุกคาบแล้ว'
          : (todayClassesCount === 0
            ? 'ไม่มีคาบสอนตามตารางวันนี้'
            : `รอเช็คชื่ออีก ${todayClassesCount - checkedClassesCount} ห้องเรียน`)),
      icon: CheckCircle2,
      iconBg: 'bg-violet-50/90 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 border border-violet-100 dark:border-violet-800/60',
      accent: '#8b5cf6',
      link: '/attendance',
      badgeText: isSemesterEnded ? 'ครบถ้วน' : `${attendancePercent}%`,
      badgeColor: (isSemesterEnded || (checkedClassesCount === todayClassesCount && todayClassesCount > 0))
        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200/60 dark:border-emerald-800/60'
        : 'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border-violet-200/60 dark:border-violet-800/60',
      progressBar: (!isSemesterEnded && todayClassesCount > 0) ? attendancePercent : null,
    },
  ];

  return (
    <section
      aria-label="ตัวชี้วัดสำคัญของระบบ"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
    >
      {metricCards.map((card, i) => (
        <Link
          key={i}
          href={card.link}
          className="stat-card group block transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl hover:shadow-indigo-500/10 active:translate-y-0"
          style={{ '--card-accent': card.accent } as React.CSSProperties}
        >
          <div className="flex items-start justify-between mb-3.5">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-xs transition-all duration-300 group-hover:scale-110 group-hover:rotate-2 ${card.iconBg}`}>
              <card.icon className="w-6 h-6" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`text-[0.68rem] font-bold px-2 py-0.5 rounded-full border ${card.badgeColor}`}>
                {card.badgeText}
              </span>
              <div className="w-7 h-7 rounded-xl bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-all duration-300 group-hover:bg-indigo-600 group-hover:text-white dark:group-hover:bg-indigo-600 dark:group-hover:text-white group-hover:rotate-12 border border-slate-200/50 dark:border-slate-700/60">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 tracking-wide">{card.title}</p>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight font-mono tabular-nums">{card.value}</span>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{card.unit}</span>
            </div>
            <p className="text-[0.72rem] text-slate-600 dark:text-slate-400 font-normal pt-0.5 line-clamp-1">{card.subtitle}</p>
          </div>

          {card.progressBar !== null && card.progressBar !== undefined && (
            <div className="mt-3 pt-2.5 border-t border-slate-100/80 dark:border-slate-800">
              <div className="flex items-center justify-between text-[0.68rem] text-slate-600 dark:text-slate-400 font-medium mb-1">
                <span>ความก้าวหน้า</span>
                <span className="font-bold text-violet-700 dark:text-violet-300">{card.progressBar}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-700 ease-out"
                  style={{ width: `${card.progressBar}%` }}
                />
              </div>
            </div>
          )}
        </Link>
      ))}
    </section>
  );
}
