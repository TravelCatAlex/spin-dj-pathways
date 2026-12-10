import Link from 'next/link';

import type { RosterView } from '../lib/signoff-mapping';
import { rosterHref } from '../lib/signoff-mapping';

/**
 * The three views of the roster, with the size of each.
 *
 * WHY THE COUNTS ARE ON THE TABS. Without them a tab is a guess: an admin part
 * way through a backfill wants to know how much is left and how much is done,
 * and those two numbers are the whole status of the job. They come from the
 * database, counted over the entire roster rather than the page (migration
 * 0080) - a tab labelled with the size of the view you are already looking at
 * would be plausible and useless.
 *
 * EVERY TAB RESETS TO PAGE 1, which is why `rosterHref` is called with 1 rather
 * than with the current page. Page 7 of "Needs attention" has no relationship to
 * page 7 of "Linked", and landing on an empty page after switching reads as a
 * broken filter.
 */
export default function ViewTabs({
  view,
  attentionCount,
  linkedCount,
  waitingCount = null,
  search,
}: {
  view: RosterView;
  attentionCount: number;
  linkedCount: number;
  /**
   * How many students are holding attended lessons (0090), or null when the
   * database does not know - then the tab is not drawn at all. NOT zero for
   * that case: a studio with nothing waiting and a portal running ahead of its
   * migration would look the same, and one of them has a real answer.
   */
  waitingCount?: number | null;
  search: string;
}) {
  const tabs: ReadonlyArray<{
    id: RosterView;
    label: string;
    count: number;
    /**
     * The count this tab is a part OF, for a tab that narrows another.
     *
     * FOUR CHIPS IN A ROW ARE A SUM INVITATION, and the first person to see
     * this page added them up: 131 + 7 + 87 = 225, against an All of 218. The
     * arithmetic was right and the tabs were wrong to invite it - the seven
     * are counted INSIDE the 131, never beside it, because SQL forces the held
     * count to zero for any student who is ready. "7 of 131" is the whole
     * explanation, and it does not need reading.
     */
    of?: number;
  }> = [
    { id: 'all', label: 'All', count: attentionCount + linkedCount },
    { id: 'attention', label: 'Needs attention', count: attentionCount },
    // THE SUBSET OF "NEEDS ATTENTION" THAT IS ACTUALLY HOLDING AN EMAIL UP,
    // and the reason this tab exists: 7 of those 131 students on 10 Dec 2026.
    // The other 124 are children nobody has taught yet. Sits beside the tab it
    // narrows, not at the end, because that is what it is for.
    ...(waitingCount === null
      ? []
      : [
          {
            id: 'waiting' as RosterView,
            label: 'Lessons waiting',
            count: waitingCount,
            of: attentionCount,
          },
        ]),
    { id: 'linked', label: 'Linked', count: linkedCount },
  ];

  return (
    <nav className="flex flex-wrap gap-2" aria-label="Which students to show">
      {tabs.map((tab) => {
        const active = tab.id === view;
        return (
          <Link
            key={tab.id}
            href={rosterHref(tab.id, 1, search)}
            aria-current={active ? 'page' : undefined}
            // Drawn tight against the tab it narrows rather than spaced evenly
            // with the rest: the gap is what says these are four peers.
            style={tab.of === undefined ? undefined : { marginLeft: '-4px' }}
            className={
              active
                ? 'rounded-full bg-purple px-3.5 py-1.5 text-[12px] font-bold text-white shadow-sm'
                : 'rounded-full border border-line bg-surface px-3.5 py-1.5 text-[12px] font-semibold text-ink-soft shadow-sm transition hover:border-purple hover:text-purple'
            }
          >
            {tab.label}
            <span
              className={
                active
                  ? 'ml-1.5 opacity-80'
                  : tab.id === 'waiting' && tab.count > 0
                    ? 'ml-1.5 font-bold text-amber-700'
                    : 'ml-1.5 text-muted'
              }
            >
              {tab.count}
            </span>
            {/* THE DENOMINATOR, which is the entire fix: a tab reading "7 of
                131" cannot be added to the 131 beside it. Only on a tab that
                is part of another - the three that partition the roster say
                nothing, because they do add up. */}
            {tab.of === undefined ? null : (
              <span className={active ? 'ml-1 opacity-70' : 'ml-1 text-muted'}>
                of {tab.of}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
