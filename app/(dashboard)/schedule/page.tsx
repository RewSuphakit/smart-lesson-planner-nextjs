import SchedulePage, { type ScheduleClassroomOption } from '@/components/pages/Schedule';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

export default async function ScheduleRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user
    ? ((await getServerClassrooms(user.id)) as unknown as ScheduleClassroomOption[])
    : [];

  return <SchedulePage initialClassrooms={initialClassrooms} />;
}
