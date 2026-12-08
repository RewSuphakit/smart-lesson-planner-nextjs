import AssignmentsPage, { type AssignmentClassroom } from '@/components/pages/Assignments';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

export default async function AssignmentsRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user
    ? ((await getServerClassrooms(user.id)) as unknown as AssignmentClassroom[])
    : [];

  return <AssignmentsPage initialClassrooms={initialClassrooms} />;
}
