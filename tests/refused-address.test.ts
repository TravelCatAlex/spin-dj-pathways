import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What the sign-in screen is told about an address that gets no code, and how often.
 *
 * A code must go to nobody new because of this, "not registered" must be true when it is
 * said, and one connection must not be able to check a whole list of addresses.
 */

type Row = { id: string };

const { db, sent } = vi.hoisted(() => ({
  db: {
    identity: null as string | null,
    rollFails: false,
    holders: {} as Record<string, Row[] | null>,
    patterns: [] as string[],
  },
  sent: [] as string[],
}));

vi.mock('../app/lib/supabase', () => ({
  serverSupabase: () => ({
    rpc: () =>
      Promise.resolve(
        db.rollFails
          ? { data: null, error: { code: 'X', message: 'down' } }
          : { data: db.identity, error: null },
      ),
    from: (table: string) => ({
      select: () => ({
        ilike: (_column: string, pattern: string) => {
          db.patterns.push(pattern);
          const data = table in db.holders ? db.holders[table] : [];
          const error = data === null ? { message: 'down' } : null;
          return { limit: () => Promise.resolve({ data, error }) };
        },
      }),
    }),
    auth: { admin: { createUser: () => Promise.resolve({ error: null }) } },
  }),
}));
vi.mock('../app/lib/supabase-session', () => ({
  sessionSupabase: () => ({
    supabase: {
      auth: {
        signInWithOtp: ({ email }: { email: string }) => {
          sent.push(email);
          return Promise.resolve({ error: null });
        },
      },
    },
    commit: (response: unknown) => response,
  }),
}));

const { POST } = await import('../app/auth/otp/route');
const { EXPLAINED_PER_WINDOW, maySayWhy, WINDOW_MS } = await import('../app/lib/refused-address');

let connection = 0;

async function ask(email: string, from = `test-${connection}`) {
  const request = new Request('http://portal.test/auth/otp', {
    method: 'POST',
    headers: { 'x-forwarded-for': `${from}, 10.0.0.1` },
    body: JSON.stringify({ email }),
  });
  const response = await POST(request as unknown as Parameters<typeof POST>[0]);
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  connection += 1; // a fresh allowance for every test
  Object.assign(db, { identity: null, rollFails: false, holders: {}, patterns: [] });
  sent.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('POST /auth/otp', () => {
  it('sends a code to a registered address, as before', async () => {
    db.identity = 'i1';
    expect(await ask('Ada@Example.test')).toEqual({ status: 202, body: { ok: true } });
    expect(sent).toEqual(['ada@example.test']);
  });

  it('says so when nobody has the address, and sends nothing', async () => {
    expect(await ask('nobody@example.test')).toEqual({
      status: 404,
      body: { error: 'not_registered' },
    });
    expect(sent).toEqual([]);
  });

  // Shared by a family, or on a record with no login: "not registered" would be false.
  it('does not call an address unregistered when somebody has it', async () => {
    for (const table of ['student', 'teacher', 'identity']) {
      db.holders = { [table]: [{ id: 'x' }] };
      expect(await ask('shared@example.test')).toEqual({
        status: 409,
        body: { error: 'not_usable' },
      });
    }
    expect(sent).toEqual([]);
  });

  it('claims nothing when it could not look', async () => {
    db.holders = { teacher: null };
    expect((await ask('nobody@example.test')).status).toBe(202);
    db.rollFails = true;
    expect((await ask('nobody@example.test')).status).toBe(202);
    expect(sent).toEqual([]);
  });

  // Unescaped, "a_a@..." matches a different person's address, and "a*" a whole letter.
  it('matches the address itself, never a pattern', async () => {
    await ask('a_b%c@example.test');
    expect(db.patterns).toEqual(Array(3).fill('a\\_b\\%c@example.test'));
    db.patterns = [];
    db.holders = { student: [{ id: 'x' }] };
    expect((await ask('a*')).body).toEqual({ error: 'not_registered' });
    expect(db.patterns).toEqual([]);
  });
});

describe('the limit on being told', () => {
  it('goes back to the neutral answer, for that connection only', async () => {
    for (let i = 0; i < EXPLAINED_PER_WINDOW; i += 1) {
      expect((await ask(`n${i}@example.test`, 'guesser')).status).toBe(404);
    }
    expect(await ask('one-more@example.test', 'guesser')).toEqual({
      status: 202,
      body: { ok: true },
    });
    expect((await ask('nobody@example.test', 'somebody-else')).status).toBe(404);
  });

  // The studio's Wi-Fi is one connection for every student on it.
  it('never stops a registered address getting its code, or counts it', async () => {
    db.identity = 'i1';
    for (let i = 0; i < EXPLAINED_PER_WINDOW + 5; i += 1) await ask('ada@example.test', 'wifi');
    expect(sent).toHaveLength(EXPLAINED_PER_WINDOW + 5);
    db.identity = null;
    expect((await ask('nobody@example.test', 'wifi')).status).toBe(404);
  });

  it('starts again when the window ends', () => {
    for (let i = 0; i < EXPLAINED_PER_WINDOW; i += 1) expect(maySayWhy('clock', 0)).toBe(true);
    expect(maySayWhy('clock', WINDOW_MS - 1)).toBe(false);
    expect(maySayWhy('clock', WINDOW_MS)).toBe(true);
  });
});
