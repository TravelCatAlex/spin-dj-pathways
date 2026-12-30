import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The note picker's students, and NOTHING ELSE read on the way to them.
 *
 * The request also read every session and attendance row until 30 Dec 2026. At
 * some 50,000 of each, 0055's per-row policies ran it out of time, it answered
 * 500, and the picker said "No students on your roster yet" to teachers who had
 * plenty. Reading either table again would pass every other test here.
 */

type Result = { data: unknown; error: { message: string } | null };

const { results, tables, user } = vi.hoisted(() => ({
  results: {} as Record<string, Result>,
  tables: [] as string[],
  user: { current: { id: 'auth-1' } as { id: string } | null },
}));

vi.mock('../app/lib/supabase-session', () => ({
  sessionSupabase: () => ({
    supabase: {
      auth: { getUser: () => Promise.resolve({ data: { user: user.current }, error: null }) },
      from: (table: string) => {
        tables.push(table);
        const answer = Promise.resolve(results[table] ?? { data: [], error: null });
        const query = Object.assign(answer, {
          select: () => query,
          order: () => query,
          limit: () => query,
        });
        return query;
      },
    },
    commit: (response: unknown) => response,
  }),
}));

const { GET } = await import('../app/api/v1/teachers/me/roster/route');

const get = () => GET({} as unknown as Parameters<typeof GET>[0]);

beforeEach(() => {
  tables.length = 0;
  user.current = { id: 'auth-1' };
  results.teacher = {
    data: [{ id: 't1', first_name: 'Test', last_name: 'Teacher' }],
    error: null,
  };
  results.student = {
    data: [
      { id: 's1', first_name: 'Ada', last_name: 'Example', email: 'ada@example.test' },
      { id: 's2', first_name: null, last_name: '', email: 'two@example.test' },
    ],
    error: null,
  };
});

describe('GET /api/v1/teachers/me/roster', () => {
  it('returns what the picker shows: id, name and email', async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      teacher: { name: 'Test Teacher' },
      students: [
        { id: 's1', name: 'Ada Example', email: 'ada@example.test' },
        // Null, so the picker falls back to the address.
        { id: 's2', name: null, email: 'two@example.test' },
      ],
    });
  });

  it('reads the teacher and the students, and no other table', async () => {
    await get();

    expect(tables).toEqual(['teacher', 'student']);
  });

  // An empty list would read as "nobody has attended", which is a different fact.
  it('says it failed when the students cannot be read', async () => {
    results.student = { data: null, error: { message: 'statement timeout' } };

    expect((await get()).status).toBe(500);
  });

  it('answers 404 for a login with no teacher row, and reads no students', async () => {
    results.teacher = { data: [], error: null };

    expect((await get()).status).toBe(404);
    expect(tables).toEqual(['teacher']);
  });

  it('answers 401 when signed out, and reads nothing', async () => {
    user.current = null;

    expect((await get()).status).toBe(401);
    expect(tables).toEqual([]);
  });
});
