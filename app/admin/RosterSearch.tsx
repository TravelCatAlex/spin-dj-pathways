import type { RosterView } from '../lib/signoff-mapping';

/**
 * Find one student in the roster.
 *
 * A PLAIN GET FORM, not a controlled input with a handler. The search belongs
 * in the URL beside the view and the page — the page is server-rendered, so a
 * search that lived in component state would be lost on every navigation, could
 * not be linked to, and would not survive the refresh that follows saving a
 * link. A form with `method="get"` puts it there with no JavaScript at all.
 *
 * THE VIEW RIDES ALONG as a hidden field. Searching while standing on "Needs
 * attention" should narrow that view, not throw the admin back to "All" — and
 * the page is deliberately NOT carried, because the row you searched for is
 * almost never on the page you were reading.
 */
export default function RosterSearch({ view, search }: { view: RosterView; search: string }) {
  return (
    // No margin of its own: the row in page.tsx owns the spacing, so this sits
    // level with the tabs rather than pushing itself away from them.
    <form method="get" action="/admin" className="flex flex-wrap items-center gap-2">
      {view !== 'all' ? <input type="hidden" name="view" value={view} /> : null}

      <label htmlFor="roster-q" className="sr-only">
        Find a student
      </label>
      <input
        id="roster-q"
        name="q"
        defaultValue={search}
        placeholder="Find a student by name or uid"
        className="w-64 rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
      />
      <button
        type="submit"
        className="rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-purple shadow-sm transition hover:border-purple"
      >
        Find
      </button>

      {/*
        Clearing is its own link rather than an empty submit, so it is obvious
        that a search is narrowing the list - with 216 students, a filtered view
        and an unfiltered one look alike at a glance.
      */}
      {search !== '' ? (
        <span className="text-[12px] text-ink-soft">
          Showing matches for &ldquo;{search}&rdquo;{' '}
          <a href={view === 'all' ? '/admin' : `/admin?view=${view}`} className="font-semibold text-purple hover:underline">
            Clear
          </a>
        </span>
      ) : null}
    </form>
  );
}
