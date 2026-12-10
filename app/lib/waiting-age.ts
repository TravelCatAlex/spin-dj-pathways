/**
 * HOW LONG A ROW HAS BEEN WAITING (royalty-reporting task 047).
 *
 * The approvals page shows two lists of things that are stuck, and until now
 * neither said for how long. A date on its own does not answer that question -
 * an admin reading "6 Dec" has to know today's date and subtract, for every
 * row, which is exactly the work a screen is for.
 *
 * COUNTED FROM A DATE THE SERVICE SENDS, never from this process's clock. The
 * portal renders on a server set to UTC and the studio is hours behind it, so
 * between evening and midnight local a `new Date()` here is already tomorrow
 * and every age on the page would be a day too large. The service holds the
 * studio's timezone as configuration and sends today's date with the queue;
 * these functions only subtract. With no such date they return null and the
 * page draws no age - a missing age is a gap, a wrong one is a lie.
 *
 * PURE, AND HERE RATHER THAN IN THE MARKUP, for the reason `unmapped-students`
 * gives: the portal has no component tests, so a rule inside a .tsx file is
 * verified by reading it.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The day number of a plain local date, or null when it is not one. */
function dayNumber(iso: string | null): number | null {
  if (iso === null) return null;
  const m = ISO.exec(iso);
  if (m === null) return null;
  // Date.UTC of the PARTS, not a parse of the string. Both dates are built the
  // same way at the same hour, so the subtraction is exact whatever the
  // runtime's timezone - and no value here is ever displayed as a date.
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : Math.round(ms / 86400000);
}

/**
 * Whole days between a lesson's date and today, as the studio counts them.
 *
 * NEGATIVE IS POSSIBLE AND IS NOT CLAMPED HERE: a lesson dated after today
 * means the dates disagree about what day it is, and a caller that wants to
 * say "today" for that can, while one that wants to notice cannot if this
 * function has already hidden it.
 */
export function daysWaiting(
  iso: string | null,
  asOf: string | null,
): number | null {
  const then = dayNumber(iso);
  const now = dayNumber(asOf);
  if (then === null || now === null) return null;
  return now - then;
}

/**
 * The age in words: "today", "1 day", "4 days".
 *
 * NO UNIT BEYOND DAYS. Weeks and months read as softer than they are - "2
 * weeks" and "16 days" are the same wait, and the second one is the one that
 * gets acted on. This list is meant to be short-lived; if it is ever old
 * enough for days to look silly, the number saying so is the point.
 */
export function waitingLabel(days: number | null): string | null {
  if (days === null) return null;
  if (days <= 0) return "today";
  return days === 1 ? "1 day" : `${String(days)} days`;
}

/**
 * The longest wait in a set of dates, for a summary line.
 *
 * Dates that cannot be read are skipped rather than counted as zero: a row
 * with no date says nothing about how long anything has waited, and treating
 * it as today would quietly shrink the oldest wait on the page.
 */
export function oldestWaiting(
  isos: readonly (string | null)[],
  asOf: string | null,
): number | null {
  let oldest: number | null = null;
  for (const iso of isos) {
    const days = daysWaiting(iso, asOf);
    if (days === null) continue;
    if (oldest === null || days > oldest) oldest = days;
  }
  return oldest;
}
