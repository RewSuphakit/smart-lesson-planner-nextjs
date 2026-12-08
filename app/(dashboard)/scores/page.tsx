import ScoresPage from '@/components/pages/Scores';
import type { Classroom } from '@/components/pages/scores/types';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

export default async function ScoresRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user ? ((await getServerClassrooms(user.id)) as unknown as Classroom[]) : [];

  return <ScoresPage initialClassrooms={initialClassrooms} />;
}
