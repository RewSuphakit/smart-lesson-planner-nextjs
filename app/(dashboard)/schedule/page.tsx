import type { ComponentProps } from 'react';
import SchedulePage, { type ScheduleClassroomOption } from '@/components/pages/Schedule';
import { getServerSession, getServerClassrooms, getServerTimetable } from '@/lib/server-session';

type ScheduleInitialTimetable = NonNullable<ComponentProps<typeof SchedulePage>>['initialTimetable'];

export default async function ScheduleRoutePage() {
  const { user } = await getServerSession();
  const [initialClassrooms, initialTimetable] = user
    ? await Promise.all([
        getServerClassrooms(user.id) as Promise<unknown> as Promise<ScheduleClassroomOption[]>,
        getServerTimetable(user.id) as Promise<unknown> as Promise<ScheduleInitialTimetable>,
      ])
    : [[], undefined];

  return (
    <SchedulePage
      initialClassrooms={initialClassrooms}
      initialTimetable={initialTimetable}
    />
  );
}
