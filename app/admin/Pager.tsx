import Link from 'next/link';

import type { PageWindow } from '../lib/signoff-mapping';

/**
 * The pager under the roster.
 *
 * LINKS, NOT BUTTONS. The page number lives in the URL (see page.tsx), so each
 * step is a real navigation: it survives a refresh, it can be bookmarked at the
 * page somebody stopped on, and the back button walks back through the roster.
 * Buttons with click handlers would need this to be a client component and would
 * give up all three.
 *
 * NO NUMBERED PAGE LINKS. Nine pages today, more as the studio grows, and
 * nobody working through this list wants page 6 specifically - they want the
 * next one, and they want to know how much is left. "26–50 of 216" answers that
 * in fewer pixels than a row of numbers, and it does not reflow when the count
 * changes under it.
 */
export default function Pager({
  page,
  hrefFor,
  label = 'Roster pages',
  total,
  window,
  hideWhenSingle,
}: {
  page: number;
  /**
   * The link to a page of THIS list. Passed in rather than built here, so the
   * roster keeps its view and search across pages and the approvals queue
   * pages itself - one pager, two lists (16 Dec 2026).
   */
  hrefFor: (page: number) => string;
  /** What the pages are of, for a screen reader. */
  label?: string;
  total: number;
  window: PageWindow;
  hideWhenSingle: boolean;
}) {
  const { firstOnPage, lastOnPage, lastPage, hasPrevious, hasNext } = window;

  // One page of students is not a thing to page through.
  if (hideWhenSingle && page === 1) return null;

  const step =
    'rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold shadow-sm transition';

  return (
    <nav
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
      aria-label={label}
    >
      <p className="text-[12px] text-ink-soft">
        Showing <strong className="font-semibold text-ink">{firstOnPage}</strong>&ndash;
        <strong className="font-semibold text-ink">{lastOnPage}</strong> of{' '}
        <strong className="font-semibold text-ink">{total}</strong>
        <span className="ml-2 text-muted">
          (page {page} of {lastPage})
        </span>
      </p>

      <div className="flex items-center gap-2">
        {/*
          A disabled step is rendered as text, not as a dead link. A link that
          goes nowhere still looks clickable and still takes a tab stop.
        */}
        {hasPrevious ? (
          <Link href={hrefFor(page - 1)} className={`${step} text-purple hover:border-purple`}>
            &larr; Previous
          </Link>
        ) : (
          <span className={`${step} cursor-default text-muted opacity-60`}>&larr; Previous</span>
        )}

        {hasNext ? (
          <Link href={hrefFor(page + 1)} className={`${step} text-purple hover:border-purple`}>
            Next &rarr;
          </Link>
        ) : (
          <span className={`${step} cursor-default text-muted opacity-60`}>Next &rarr;</span>
        )}
      </div>
    </nav>
  );
}
