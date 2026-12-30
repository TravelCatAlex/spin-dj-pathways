import type { serverSupabase } from './supabase';

/**
 * WHY AN ADDRESS GOT NO CODE, for the sign-in screen to say so.
 *
 * `app.identity_for_email()` answers null for two different facts, and calling both
 * "not registered" would be false for real families: on 30 Dec 2026, 51 addresses were
 * shared by 123 people, and 47 students with an address had no login. So a null is
 * looked at again here:
 *
 *   not_registered  no student, teacher or administrator has this address
 *   not_usable      somebody has it, but it does not lead to exactly one login
 *
 * SAYING EITHER IS A DISCLOSURE. It tells whoever typed the address whether the studio
 * knows it. That was asked for over silence, knowing the trade (30 Dec 2026);
 * `maySayWhy` is what keeps it from being a way to check a whole list.
 */
export type Refusal = 'not_registered' | 'not_usable';

type Admin = ReturnType<typeof serverSupabase>;

/** Null when it could not be looked up: the caller must then not claim to know. */
export async function whyRefused(admin: Admin, address: string): Promise<Refusal | null> {
  // `*` is a wildcard PostgREST has no escape for, so "a*" would match every address
  // starting with a. No address on the roll contains one.
  if (address.includes('*')) return 'not_registered';
  const exactly = address.replace(/[\\%_]/g, '\\$&');

  const answers = await Promise.all([
    admin.from('student').select('id').ilike('email', exactly).limit(1),
    admin.from('teacher').select('id').ilike('email', exactly).limit(1),
    admin.from('identity').select('id').ilike('admin_email', exactly).limit(1),
  ]);

  if (answers.some(({ data }) => (data?.length ?? 0) > 0)) return 'not_usable';
  return answers.some(({ error }) => error) ? null : 'not_registered';
}

/** Refusals explained to one connection before the screen goes back to saying nothing. */
export const EXPLAINED_PER_WINDOW = 10;
export const WINDOW_MS = 15 * 60_000;
/** Connections remembered at once, so a flood of them cannot fill the memory. */
const REMEMBERED = 10_000;

const seen = new Map<string, { count: number; until: number }>();

/**
 * Whether this connection may still be told why an address was refused.
 *
 * OVER THE LIMIT NOBODY IS LOCKED OUT. The route goes back to the one answer it gives
 * everybody, and a registered address still gets its code - so a student on the studio's
 * Wi-Fi is not shut out by somebody else's guessing on it.
 *
 * KEPT IN THIS SERVER'S MEMORY, SO IT SLOWS GUESSING AND DOES NOT END IT: another
 * instance, or a restart, counts from zero, and so does another connection. A firewall
 * rule on `/auth/otp` in Vercel is the version that holds across all of them.
 */
export function maySayWhy(connection: string, now = Date.now()): boolean {
  const entry = seen.get(connection);
  if (entry && entry.until > now) {
    entry.count += 1;
    return entry.count <= EXPLAINED_PER_WINDOW;
  }

  seen.delete(connection);
  if (seen.size >= REMEMBERED) {
    for (const [key, { until }] of seen) if (until <= now) seen.delete(key);
    // Every one of them still counting: say nothing rather than forget somebody.
    if (seen.size >= REMEMBERED) return false;
  }
  seen.set(connection, { count: 1, until: now + WINDOW_MS });
  return true;
}
