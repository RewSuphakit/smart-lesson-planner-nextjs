import AttendancePage from '@/components/pages/Attendance';
import { getServerSession, getServerClassrooms, getServerTimetable } from '@/lib/server-session';
import type { Classroom, TimetableEntry } from '@/components/pages/attendance/types';

export default async function AttendanceRoutePage() {
  const { user } = await getServerSession();
  const [initialClassrooms, initialTimetable] = user
    ? await Promise.all([
        getServerClassrooms(user.id) as Promise<unknown> as Promise<Classroom[]>,
        getServerTimetable(user.id),
      ])
    : [[], null];

  return (
    <AttendancePage
      initialClassrooms={initialClassrooms}
      initialTimetableEntries={(initialTimetable?.entries as unknown as TimetableEntry[]) ?? []}
    />
  );
}
