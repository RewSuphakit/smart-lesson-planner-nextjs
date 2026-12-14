export interface DashboardData {
  totalClassrooms: number;
  totalStudents: number;
  isSemesterEnded?: boolean;
  activeSemester?: {
    id: number;
    name: string;
    term_number: number;
    academic_year: string;
    is_active: boolean;
  } | null;
  todayStats?: {
    totalClasses: number;
    checkedClasses: number;
    totalWeeklyHours: number;
    todayAttendanceRate: number | null;
    isSemesterEnded?: boolean;
  };
  todaySchedule?: Array<{
    id: number;
    subject_code: string;
    subject_name: string;
    room: string;
    group_name: string;
    start_period: number;
    end_period: number;
    start_time: string;
    end_time: string;
    hours: number;
    entry_type: string;
    color: string;
    classroom_id: number | null;
    classroom_name: string | null;
    is_attendance_checked: boolean;
  }>;
  upcomingSchedules: Array<{
    scheduled_date: string;
    start_time: string;
    end_time: string;
    status: string;
    lesson_title: string;
    subject: string;
  }>;
  atRiskStudents?: Array<{
    student_id: number;
    student_name: string;
    student_code: string | null;
    classroom_name: string;
    reason: string;
    type: string;
    absent_count?: number;
    max_allowed?: number;
    remaining?: number;
    avatar?: string | null;
  }>;
  pendingTasks?: Array<{
    type: string;
    classroom_name: string;
    message: string;
    link: string;
  }>;
}

export const entryTypeConfig: Record<string, { label: string; badge: string; border: string; dot: string }> = {
  lecture: {
    label: 'ทฤษฎี',
    badge: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/60',
    border: 'border-indigo-500',
    dot: 'bg-indigo-500',
  },
  lab: {
    label: 'ปฏิบัติ',
    badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60',
    border: 'border-emerald-500',
    dot: 'bg-emerald-500',
  },
  activity: {
    label: 'กิจกรรม',
    badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60',
    border: 'border-amber-500',
    dot: 'bg-amber-500',
  },
  homeroom: {
    label: 'โฮมรูม',
    badge: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200/80 dark:border-purple-800/60',
    border: 'border-purple-500',
    dot: 'bg-purple-500',
  },
};

export const teacherQuotes = [
  '“การสอนที่ดีไม่ใช่แค่การถ่ายทอดความรู้ แต่คือการจุดประกายความคิด”',
  '“ทุกความพยายามในการสอนของคุณครู กำลังสร้างอนาคตของเด็กทุกคน”',
  '“เริ่มต้นวันใหม่ด้วยพลังบวก เพื่อชั้นเรียนที่มีความสุขและมีชีวิตชีวา”',
  '“การจัดการชั้นเรียนที่ดี ช่วยสร้างบรรยากาศแห่งการเรียนรู้อย่างยั่งยืน”',
];
