'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Calendar, Clock, Loader2, AlertTriangle, CheckCircle2, Download,
  ChevronRight, Award, Layers, CalendarDays, Clock3, TrendingUp,
} from 'lucide-react';
import { format } from 'date-fns';
import { th } from 'date-fns/locale';
import { DashboardData, teacherQuotes } from './types';

function LiveClock() {
  const [time, setTime] = useState<string>('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const mins = String(now.getMinutes()).padStart(2, '0');
      const secs = String(now.getSeconds()).padStart(2, '0');
      setTime(`${hours}:${mins}:${secs} น.`);
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  return <span className="min-w-[85px]">{time || '--:--:-- น.'}</span>;
}

interface HeroBannerProps {
  userName?: string | null;
  activeSemester?: DashboardData['activeSemester'];
  isSemesterEnded: boolean;
  todayClassesCount: number;
  pendingTasksCount: number;
  atRiskCount: number;
  attendanceRate: number | null;
  exporting: boolean;
  onExportAllData: () => void;
}

export function HeroBanner({
  userName,
  activeSemester,
  isSemesterEnded,
  todayClassesCount,
  pendingTasksCount,
  atRiskCount,
  attendanceRate,
  exporting,
  onExportAllData,
}: HeroBannerProps) {
  const greeting = useMemo(() => {
    const bangkokHourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const hour = Number.parseInt(bangkokHourStr, 10) % 24;
    if (hour >= 5 && hour < 12) {
      return {
        title: 'สวัสดีตอนเช้า',
        subtext: 'ขอให้เป็นเช้าที่สดใส เปี่ยมด้วยพลังและความสุขในการจัดการเรียนรู้นะครับ',
        icon: '☀️',
        quote: teacherQuotes[0],
      };
    }
    if (hour >= 12 && hour < 17) {
      return {
        title: 'สวัสดีตอนบ่าย',
        subtext: 'ช่วงบ่ายของการสอน ขอให้การจัดกิจกรรมในชั้นเรียนราบรื่นและมีชีวิตชีวา',
        icon: '🌤️',
        quote: teacherQuotes[1],
      };
    }
    if (hour >= 17 && hour < 20) {
      return {
        title: 'สวัสดีตอนเย็น',
        subtext: 'ใกล้หมดวันแล้ว อย่าลืมตรวจเช็คความเรียบร้อยของคะแนนและการเช็คชื่อนะครับ',
        icon: '🌅',
        quote: teacherQuotes[2],
      };
    }
    return {
      title: 'สวัสดีตอนค่ำ',
      subtext: 'พักผ่อนให้เต็มที่เพื่อเตรียมพร้อมสำหรับการจัดการเรียนรู้ในวันถัดไปนะครับ',
      icon: '🌙',
      quote: teacherQuotes[3],
    };
  }, []);

  return (
    <section
      aria-label="สรุปภาพรวมและข้อมูลต้อนรับ"
      className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-900 via-indigo-800 to-purple-950 text-white shadow-xl shadow-indigo-950/15 p-6 sm:p-8 lg:p-10 border border-white/10"
    >
      <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/3 w-64 h-64 bg-indigo-400/15 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px] opacity-10 pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-3.5 max-w-2xl">
          <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-medium text-indigo-100 shadow-xs">
            <div className="flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-indigo-300" />
              <span suppressHydrationWarning>{format(new Date(), 'EEEEที่ d MMMM yyyy', { locale: th })}</span>
            </div>
            <span className="w-1 h-1 rounded-full bg-indigo-300/80" />
            <div className="flex items-center gap-1.5 font-mono tabular-nums text-indigo-200">
              <Clock className="w-3 h-3 text-indigo-300" />
              <LiveClock />
            </div>
            {activeSemester ? (
              <Link
                href="/semesters"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[0.72rem] font-bold border border-white/20 transition-colors group/sem"
                title="จัดการภาคเรียน"
              >
                <Layers className="w-3 h-3 text-indigo-300" />
                <span>{activeSemester.name}</span>
                <ChevronRight className="w-2.5 h-2.5 text-indigo-300 group-hover/sem:translate-x-0.5 transition-transform" />
              </Link>
            ) : isSemesterEnded ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 text-[0.68rem] font-bold">
                สิ้นสุดภาคเรียนแล้ว 🎉
              </span>
            ) : (
              <span className="text-white/80">ภาคเรียนปัจจุบัน</span>
            )}
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" title="ระบบเชื่อมต่อปกติ" />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-3xl sm:text-4xl select-none animate-float">{greeting.icon}</span>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white drop-shadow-sm">
              {greeting.title}, <span className="bg-gradient-to-r from-white via-indigo-100 to-indigo-200 bg-clip-text text-transparent inline-block min-w-[100px]">คุณครู{userName || 'ผู้สอน'}</span>
            </h1>
          </div>

          <p className="text-sm sm:text-base text-indigo-100/90 leading-relaxed font-normal">
            {isSemesterEnded
              ? 'ขอแสดงความยินดีกับคุณครูที่จัดการเรียนรู้และสอนเสร็จสิ้นครบถ้วนตลอดทั้งภาคเรียนแล้วครับ'
              : greeting.subtext}
          </p>
          <p className="text-xs text-indigo-200/75 italic font-light">{greeting.quote}</p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isSemesterEnded ? (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/25 backdrop-blur-sm border border-emerald-400/40 text-xs text-emerald-200 flex items-center gap-2 shadow-xs">
                <Award className="w-3.5 h-3.5 text-emerald-300" />
                <span>สิ้นสุดการเรียนการสอนภาคเรียนนี้แล้ว</span>
              </div>
            ) : (
              <div className="px-3 py-1.5 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 text-xs text-white/95 flex items-center gap-2 shadow-xs transition-all hover:bg-white/15">
                <Clock3 className="w-3.5 h-3.5 text-amber-300" />
                <span>วันนี้มี <strong>{todayClassesCount}</strong> คาบสอน</span>
              </div>
            )}

            {pendingTasksCount > 0 ? (
              <div className="px-3 py-1.5 rounded-xl bg-amber-500/25 backdrop-blur-sm border border-amber-400/40 text-xs text-amber-200 flex items-center gap-2 shadow-xs transition-all hover:bg-amber-500/35">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                <span>งานที่ต้องทำ <strong>{pendingTasksCount}</strong> รายการ</span>
              </div>
            ) : (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/25 backdrop-blur-sm border border-emerald-400/40 text-xs text-emerald-200 flex items-center gap-2 shadow-xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                <span>ไม่มีงานค้างวันนี้</span>
              </div>
            )}

            {atRiskCount > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-rose-500/25 backdrop-blur-sm border border-rose-400/40 text-xs text-rose-200 flex items-center gap-2 shadow-xs transition-all hover:bg-rose-500/35">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-300" />
                <span>เฝ้าระวัง <strong>{atRiskCount}</strong> คน</span>
              </div>
            )}

            {attendanceRate !== null && !isSemesterEnded && (
              <div className="px-3 py-1.5 rounded-xl bg-violet-500/25 backdrop-blur-sm border border-violet-400/40 text-xs text-violet-200 flex items-center gap-2 shadow-xs">
                <TrendingUp className="w-3.5 h-3.5 text-violet-300" />
                <span>เข้าเรียนวันนี้ <strong>{attendanceRate}%</strong></span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-col lg:flex-row items-stretch gap-2.5 w-full sm:w-auto shrink-0 pt-2 lg:pt-0">
          {isSemesterEnded ? (
            <Link
              href="/grades"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-indigo-950 hover:bg-indigo-50 font-bold text-xs transition-all duration-300 shadow-md hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 group"
            >
              <Award className="w-4 h-4 text-purple-600 transition-transform duration-300 group-hover:scale-110" />
              <span>ตัดเกรด & ประเมินผล</span>
              <ChevronRight className="w-3.5 h-3.5 text-indigo-400 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          ) : (
            <Link
              href="/attendance"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-indigo-950 hover:bg-indigo-50 font-bold text-xs transition-all duration-300 shadow-md hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 group"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 transition-transform duration-300 group-hover:scale-110" />
              <span>เช็คชื่อด่วน</span>
              <ChevronRight className="w-3.5 h-3.5 text-indigo-400 transition-transform duration-300 group-hover:translate-x-0.5" />
            </Link>
          )}

          <Link
            href="/schedule"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 backdrop-blur-md transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 group"
          >
            <Calendar className="w-4 h-4 text-indigo-200 transition-transform duration-300 group-hover:scale-110" />
            <span>ดูตารางสอน</span>
          </Link>

          <button
            onClick={onExportAllData}
            disabled={exporting}
            aria-label="สำรองข้อมูลทั้งระบบเป็นไฟล์ ZIP"
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 backdrop-blur-md transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:pointer-events-none"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin text-white" />
            ) : (
              <Download className="w-4 h-4 text-indigo-200" />
            )}
            <span>{exporting ? 'กำลังสำรองข้อมูล...' : 'สำรองข้อมูล (ZIP)'}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
