import type { ComponentProps } from 'react';
import StudentsPage from '@/components/pages/Students';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

type StudentsInitialClassrooms = NonNullable<ComponentProps<typeof StudentsPage>>['initialClassrooms'];

export default async function StudentsRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user
    ? ((await getServerClassrooms(user.id)) as unknown as StudentsInitialClassrooms)
    : [];

  return <StudentsPage initialClassrooms={initialClassrooms} />;
}
