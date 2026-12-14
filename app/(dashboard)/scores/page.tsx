import ScoresPage from '@/components/pages/Scores';
import type { Classroom } from '@/components/pages/scores/types';
import type { ScoreTimetableEntry } from '@/components/pages/scores/useScoresMatrix';
import { getServerSession, getServerClassrooms, getServerTimetable } from '@/lib/server-session';

export default async function ScoresRoutePage() {
  const { user } = await getServerSession();
  const [initialClassrooms, initialTimetable] = user
    ? await Promise.all([
        getServerClassrooms(user.id) as Promise<unknown> as Promise<Classroom[]>,
        getServerTimetable(user.id),
      ])
    : [[], null];

  return (
    <ScoresPage
      initialClassrooms={initialClassrooms}
      initialTimetableEntries={(initialTimetable?.entries as unknown as ScoreTimetableEntry[]) ?? []}
    />
  );
}
