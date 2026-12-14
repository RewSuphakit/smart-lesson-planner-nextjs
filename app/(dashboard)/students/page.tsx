import type { ComponentProps } from 'react';
import StudentsPage from '@/components/pages/Students';
import { getServerSession, getServerClassrooms, getServerStudentsPage } from '@/lib/server-session';

type StudentsInitialClassrooms = NonNullable<ComponentProps<typeof StudentsPage>>['initialClassrooms'];
type StudentsInitialPage = NonNullable<ComponentProps<typeof StudentsPage>>['initialStudentsPage'];

export default async function StudentsRoutePage() {
  const { user } = await getServerSession();
  const [initialClassrooms, initialStudentsPage] = user
    ? await Promise.all([
        getServerClassrooms(user.id) as Promise<unknown> as Promise<StudentsInitialClassrooms>,
        getServerStudentsPage(user.id) as Promise<unknown> as Promise<StudentsInitialPage>,
      ])
    : [[], null];

  return (
    <StudentsPage
      initialClassrooms={initialClassrooms}
      initialStudentsPage={initialStudentsPage}
    />
  );
}
