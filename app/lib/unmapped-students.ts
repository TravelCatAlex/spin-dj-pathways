/**
 * THE UNMAPPED LESSONS, GROUPED BY THE STUDENT THEY BELONG TO
 * (royalty-reporting task 047).
 *
 * The service sends one row per lesson, and at the time this was written that
 * was 115 rows across 64 students. A flat list of 115 is a wall; what an admin
 * does about it is per STUDENT - map one parent and every lesson of theirs is
 * released at once, including the ones not yet taught. So the unit on the page
 * is the student, and the lesson count is how urgent that student is.
 *
 * WHY THIS IS A PURE MODULE AND NOT PART OF THE COMPONENT. The portal has no
 * jsdom and no component-testing setup, so anything inside a .tsx file is
 * verified only by reading it. The grouping rules below - keyed on uid, ordered
 * by count, the date range - are exactly the kind that break quietly when
 * somebody edits the markup around them, so they live here where a test can
 * reach them. Same reason as `send-confirmation.ts`.
 */

import type { UnmappedLesson } from "./signoff-service";

/** One student and every lesson of theirs that is waiting on a mapping. */
export interface UnmappedStudent {
  /** Stable within one render; for React keys and nothing else. */
  readonly key: string;
  readonly uid: string | null;
  readonly studentName: string | null;
  readonly lessonCount: number;
  /** "9 Dec", "1-9 Dec", "28 Nov - 9 Dec", or null when no date is readable. */
  readonly range: string | null;
  /**
   * The EARLIEST lesson of theirs, `YYYY-MM-DD`, for an age in days.
   *
   * The earliest and not the latest, because the question the page asks is how
   * long this student has been stuck. A student taught again yesterday is no
   * less overdue than one whose only lesson was a week ago - the wait is
   * measured from where it started.
   */
  readonly firstDateIso: string | null;
  /** What to put in /admin?q= to find this student, or null when unnameable. */
  readonly search: string | null;
  /**
   * The FI group, and who taught.
   *
   * CARRIED BECAUSE THE GROUPING WAS THROWING THEM AWAY. Every lesson holds
   * both, and collapsing a student's lessons into one row dropped them - which
   * left a row with a name, a number and a button, and a hand's width of empty
   * table between them. They are also the two facts an admin uses to chase a
   * mapping: the FI says which programme the student is under (ISS, AIM,
   * F.R.E.E. Services all appear), and the teacher is the person who can ask
   * the family for a guardian's address.
   *
   * Summaries rather than raw arrays, because "which of these is shown and how
   * is the rest counted" is a rule, and rules that live in markup are not
   * tested here. Measured on the real set: 0 students of 64 had more than one
   * FI, 6 had more than one teacher - so the overflow case is rare but real.
   */
  readonly fiSummary: string | null;
  readonly teacherSummary: string | null;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * "2026-12-09" → "9 Dec". Null for anything that is not a plain local date.
 *
 * SLICED, NOT PARSED. `new Date('2026-12-09')` is read as UTC and prints as
 * 8 December anywhere west of Greenwich, which is where this studio is. A date
 * that is already local must never be put through a Date to be displayed.
 */
export function shortDate(iso: string | null): string | null {
  if (iso === null) return null;
  const m = ISO.exec(iso);
  if (m === null) return null;
  const month = MONTHS[Number(m[2]) - 1];
  if (month === undefined) return null;
  return `${String(Number(m[3]))} ${month}`;
}

/**
 * The span two dates cover, collapsed when it reads the same either way:
 * one date, or two in one month, or two months.
 */
export function dateRange(
  first: string | null,
  last: string | null,
): string | null {
  const a = shortDate(first);
  const b = shortDate(last);
  if (a === null || b === null) return a ?? b;
  if (a === b) return a;
  // Same month, so the month is said once: "1-9 Dec", not "1 Dec - 9 Dec".
  const [, monthA] = a.split(" ");
  const [dayB, monthB] = b.split(" ");
  if (monthA === monthB)
    return `${a.split(" ")[0]}-${dayB ?? ""} ${monthB ?? ""}`;
  return `${a} - ${b}`;
}

/**
 * The distinct, non-blank values in a column of one student's lessons, shown as
 * one and a count: "Kenyon Smith", or "Kenyon Smith +1".
 *
 * NOT ALL OF THEM JOINED. Two teachers is already two lines in a table cell,
 * and the question the cell answers - who do I ask about this student - is
 * answered by the first name plus the knowledge that there are others.
 */
export function summarise(values: readonly (string | null)[]): string | null {
  const distinct = [
    ...new Set(values.map((v) => v?.trim() ?? "").filter((v) => v !== "")),
  ].sort();
  const first = distinct[0];
  if (first === undefined) return null;
  return distinct.length === 1
    ? first
    : `${first} +${String(distinct.length - 1)}`;
}

/**
 * Every unmapped lesson, gathered under its student, the student with the most
 * lessons first.
 *
 * KEYED ON `uid`, NEVER ON THE NAME. Two children can share a name, and merging
 * them under one heading would send an admin to map a parent for the wrong one -
 * silently, because the merged row looks exactly like a real one. A lesson with
 * no uid cannot be grouped safely at all, so it stands alone rather than being
 * folded in with every other nameless row.
 *
 * ORDERED BY LESSON COUNT because that is the order the work pays off in: one
 * mapping clears five lessons at the top of the list and one at the bottom.
 * Name breaks the tie, so the order is stable between renders rather than
 * depending on whatever order the rows arrived in.
 */
export function groupUnmapped(
  lessons: readonly UnmappedLesson[],
): UnmappedStudent[] {
  const groups = new Map<string, { lessons: UnmappedLesson[] }>();

  for (const lesson of lessons) {
    const key =
      lesson.uid === null ? `lesson:${lesson.id}` : `uid:${lesson.uid}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { lessons: [lesson] });
    else group.lessons.push(lesson);
  }

  const out: UnmappedStudent[] = [];
  for (const [key, group] of groups) {
    const dates = group.lessons
      .map((l) => l.lesson_date_iso)
      .filter((d): d is string => d !== null)
      .sort();
    const first = group.lessons[0];
    const name = first?.student_name ?? null;
    out.push({
      key,
      uid: first?.uid ?? null,
      studentName: name,
      lessonCount: group.lessons.length,
      range: dateRange(dates[0] ?? null, dates[dates.length - 1] ?? null),
      firstDateIso: dates[0] ?? null,
      // A blank name is not a search term - it would return the whole roster.
      search: name === null || name.trim() === "" ? null : name.trim(),
      fiSummary: summarise(group.lessons.map((l) => l.fi_title)),
      teacherSummary: summarise(group.lessons.map((l) => l.teacher_name)),
    });
  }

  return out.sort(
    (a, b) =>
      b.lessonCount - a.lessonCount ||
      (a.studentName ?? "").localeCompare(b.studentName ?? "") ||
      a.key.localeCompare(b.key),
  );
}
