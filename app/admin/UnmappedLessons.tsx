import Link from "next/link";

import { groupUnmapped } from "../lib/unmapped-students";
import type { UnmappedLesson } from "../lib/signoff-service";
import { daysWaiting, waitingLabel } from "../lib/waiting-age";

/**
 * THE LESSONS NOBODY CAN BE SENT, under the approval queue
 * (royalty-reporting task 047).
 *
 * WHY THERE IS NO SEND BUTTON HERE, and why that is not an omission. A lesson
 * is on this list because no parent is mapped to sign for it, so there is no
 * address to send to. A Send button would be a button that can only fail. The
 * remedy is one screen away and it is the right one: map the parent, and every
 * lesson of that student's - these and the ones not yet taught - is released
 * together.
 *
 * SO THE ROW'S ACTION IS THE REMEDY, drawn as a button rather than a bare link:
 * it is the only thing to do on this half of the page, and an admin scanning
 * for what to click should not have to find a word of body text.
 *
 * AMBER, MATCHING "No parent recorded" ON THE ROSTER. The same condition is
 * already coloured that way on /admin, and a second colour for one state would
 * teach an admin the two screens are about different things. Colour never
 * carries the meaning alone - every badge here says its words too.
 *
 * NOT A CLIENT COMPONENT. Nothing here is interactive; it is a list and some
 * links. The queue above it needs state because it sends.
 *
 * THE GROUPING RULES LIVE IN `../lib/unmapped-students`, not in this file, so
 * they can be tested - the portal has no component-testing setup, and markup
 * is the easiest place to break a rule without anything going red.
 */
export default function UnmappedLessons({
  lessons,
  asOf = null,
}: {
  lessons: UnmappedLesson[];
  /**
   * Today, in the studio's timezone, from the service. Null draws no age at
   * all rather than falling back to this server's clock, which is UTC and is
   * already tomorrow for the last five hours of every studio day.
   */
  asOf?: string | null;
}) {
  const students = groupUnmapped(lessons);

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">
          Waiting on a parent mapping
        </h2>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
          {students.length === 1 ? "1 student" : `${students.length} students`}
        </span>
      </div>

      {/* SAID BEFORE THE LIST, because the list itself looks like a queue and
          is not one. An admin who reads it as "these need sending" will go
          looking for a button that is deliberately absent. */}
      <p className="mt-1.5 max-w-[70ch] text-[13px] leading-relaxed text-ink-soft">
        Nobody is mapped to sign for{" "}
        {lessons.length === 1
          ? "this attended lesson"
          : `these ${lessons.length} attended lessons`}
        , so there is nothing to send from here. Mapping a parent releases every
        lesson of that student&rsquo;s at once, on the next sync run.
      </p>

      <div className="mt-3 overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line bg-canvas text-left">
              <th className="px-4 py-2.5 text-[12px] font-semibold text-ink-soft">
                Student
              </th>
              {/* THE GAP THIS FILLS WAS NOT DECORATION. A name, a number and a
                  button left a hand's width of empty table between them, and
                  the two facts an admin uses to chase a mapping - which
                  programme, and who taught - were being thrown away by the
                  grouping. */}
              <th className="whitespace-nowrap px-4 py-2.5 text-[12px] font-semibold text-ink-soft">
                FI
              </th>
              <th className="whitespace-nowrap px-4 py-2.5 text-[12px] font-semibold text-ink-soft">
                Teacher
              </th>
              <th className="w-px whitespace-nowrap px-4 py-2.5 text-[12px] font-semibold text-ink-soft">
                Held
              </th>
              <th className="w-px px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {students.map((student) => {
              const age = waitingLabel(daysWaiting(student.firstDateIso, asOf));
              return (
                <tr
                  key={student.key}
                  className="border-b border-line transition last:border-b-0 hover:bg-canvas"
                >
                  <td className="px-4 py-3">
                    <span className="block text-[13px] font-semibold text-ink">
                      {student.studentName ?? (
                        <span className="font-normal text-muted">
                          Name unknown
                        </span>
                      )}
                    </span>
                    {/* The dates sit UNDER the name rather than in a column of
                      their own: they say whether this is a new gap or an old
                      one, and they belong to the student, not to a count. */}
                    {/* THE DATES, AND HOW LONG AGO THAT WAS. The range says
                      which lessons; the age says whether this is a new gap or
                      one that has been ignored for a week, which is the thing
                      an admin is deciding between rows on. Counted from the
                      student's EARLIEST lesson - coming back for another
                      lesson does not make the wait younger. */}
                    {student.range === null ? null : (
                      <span className="mt-0.5 block text-[11px] text-muted">
                        {student.range}
                        {age === null ? "" : ` · waiting ${age}`}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-ink-soft">
                    {student.fiSummary ?? (
                      <span className="text-muted">&mdash;</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-ink-soft">
                    {student.teacherSummary ?? (
                      <span className="text-muted">&mdash;</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                      {student.lessonCount === 1
                        ? "1 lesson"
                        : `${student.lessonCount} lessons`}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {/* Pre-searched, so the admin lands on the student rather than
                      on a roster of several hundred to scroll. A row with no
                      name has nothing to search for and gets no link. */}
                    {student.search === null ? (
                      <span className="text-[12px] text-muted">
                        no name to search
                      </span>
                    ) : (
                      <Link
                        href={`/admin?q=${encodeURIComponent(student.search)}`}
                        className="inline-block rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple"
                      >
                        Map a parent
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
