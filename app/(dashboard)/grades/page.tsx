import GradesPage, { type Classroom } from '@/components/pages/Grades';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

export default async function GradesRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user ? ((await getServerClassrooms(user.id)) as unknown as Classroom[]) : [];

  return <GradesPage initialClassrooms={initialClassrooms} />;
}
