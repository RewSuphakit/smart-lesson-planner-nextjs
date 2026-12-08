import type { ComponentProps } from 'react';
import AffectivePage from '@/components/pages/Affective';
import { getServerSession, getServerClassrooms } from '@/lib/server-session';

type AffectiveInitialClassrooms = NonNullable<ComponentProps<typeof AffectivePage>>['initialClassrooms'];

export default async function AffectiveRoutePage() {
  const { user } = await getServerSession();
  const initialClassrooms = user
    ? ((await getServerClassrooms(user.id)) as unknown as AffectiveInitialClassrooms)
    : [];

  return <AffectivePage initialClassrooms={initialClassrooms} />;
}
