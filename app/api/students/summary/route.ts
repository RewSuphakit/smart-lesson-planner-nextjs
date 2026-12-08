import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withAuth } from '@/lib/apiHandler';
import { getOrSetCache, userCacheKey } from '@/lib/cache';

/**
 * GET /api/students/summary
 * Returns lightweight student counts grouped by branch & gradeLevel for filter chips
 * without transferring full student rows.
 */
export const GET = withAuth(async (_request, user) => {
  const summary = await getOrSetCache(
    userCacheKey(user.id, 'students', 'summary'),
    60,
    async () => {
      const grouped = await prisma.student.groupBy({
        by: ['branch', 'gradeLevel'],
        where: { userId: user.id },
        _count: { _all: true },
      });

      let totalCount = 0;
      const groups = grouped.map((row) => {
        const count = row._count._all;
        totalCount += count;
        return {
          branch: row.branch,
          gradeLevel: row.gradeLevel,
          count,
        };
      });

      return { totalCount, groups };
    }
  );

  return NextResponse.json({ data: summary });
}, 'Failed to get student summary');
