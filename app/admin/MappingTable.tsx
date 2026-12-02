'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';

import type { RelationshipOption, RosterRow, RowState } from '../lib/signoff-mapping';
import { fiSummary, relationshipLabel, saveWarning, wlProfileUrl } from '../lib/signoff-mapping';

/**
 * The list, and the form for one row.
 *
 * A CLIENT COMPONENT because searching and saving happen without leaving the
 * page: the admin has WellnessLiving open in the next tab, and a full navigation
 * per student would lose their place in a list of 216.
 *
 * EVERY DECISION IT MAKES COMES FROM `signoff-mapping.ts` — which types may
 * sign, what to warn, what state a row is in. None of it is decided in this
 * file, because this file is the hardest place to test and the easiest place to
 * let a rule drift away from the database.
 *
 * Styling is Tailwind utilities, per globals.css.
 */

interface Props {
  readonly roster: readonly RosterRow[];
  readonly options: readonly RelationshipOption[];
}

interface Candidate {
  uid: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

/**
 * Colour carries the same four states the text does, never instead of it. An
 * admin scanning 216 rows reads the badge; anyone who cannot tell these colours
 * apart reads exactly the same words.
 */
const STATE: Readonly<Record<RowState, { label: string; className: string }>> = {
  unmapped: {
    label: 'No parent recorded',
    className: 'bg-amber-50 text-amber-800',
  },
  held: {
    label: 'Cannot sign — held',
    className: 'bg-red-50 text-red-700',
  },
  unreachable: {
    label: 'No email — held',
    className: 'bg-red-50 text-red-700',
  },
  ready: {
    label: 'Ready',
    className: 'bg-green-50 text-green-700',
  },
};

const CELL = 'px-3 py-2.5 align-top text-[13px]';

export default function MappingTable({ roster, options }: Props) {
  const router = useRouter();
  const [openUid, setOpenUid] = useState<string | null>(null);

  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line bg-canvas text-left">
            <th scope="col" className={`${CELL} font-semibold text-ink-soft`}>
              Student
            </th>
            <th scope="col" className={`${CELL} font-semibold text-ink-soft`}>
              FI
            </th>
            <th scope="col" className={`${CELL} font-semibold text-ink-soft`}>
              Parent
            </th>
            <th scope="col" className={`${CELL} font-semibold text-ink-soft`}>
              State
            </th>
            <th scope="col" className={`${CELL} font-semibold text-ink-soft`} />
          </tr>
        </thead>
        <tbody>
          {roster.map((row) => {
            // Decided by signoff_admin_roster() (0078), so the badge and the
            // count above the table can never disagree.
            const state = row.state;
            const open = openUid === row.uid;
            return (
              <Fragment key={row.uid}>
                <tr
                  className={`border-b border-line ${open ? 'bg-purple-50/40' : 'hover:bg-canvas'}`}
                >
                  <td className={CELL}>
                    <span className="font-semibold text-ink">
                      {row.student_name || '(no name)'}
                    </span>
                    <span className="ml-2 text-[11px] text-muted">{row.uid}</span>
                  </td>
                  <td className={`${CELL} text-ink-soft`}>{fiSummary(row.fi_titles)}</td>
                  <td className={CELL}>
                    {row.relationship_type === null ? (
                      <span className="text-muted">&mdash;</span>
                    ) : (
                      <>
                        {/*
                          The recorded parent links to their own profile too, so
                          a mapping can be re-checked months later without
                          searching for them again. `parent_uid` is null only
                          when the address was typed by hand for somebody with no
                          WellnessLiving profile - and then there is no profile
                          to link to.
                        */}
                        {row.parent_uid === null ? (
                          <span className="text-ink">{row.parent_name || '(typed address)'}</span>
                        ) : (
                          <a
                            href={wlProfileUrl(row.parent_uid)}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="font-semibold text-purple hover:underline"
                          >
                            {row.parent_name || '(no name)'}
                          </a>
                        )}
                        <span className="text-muted">
                          {' '}
                          &middot; {relationshipLabel(row.relationship_type)}
                        </span>
                        <br />
                        <span
                          className={
                            row.parent_email === null
                              ? 'text-[12px] text-red-700'
                              : 'text-[12px] text-muted'
                          }
                        >
                          {row.parent_email ?? 'no email on their profile'}
                        </span>
                      </>
                    )}
                  </td>
                  <td className={CELL}>
                    <span
                      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${STATE[state].className}`}
                    >
                      {STATE[state].label}
                    </span>
                  </td>
                  <td className={`${CELL} whitespace-nowrap text-right`}>
                    {/* The one place this portal points at WellnessLiving. A link
                        for a human to click: nothing is sent, nothing read back. */}
                    <a
                      href={wlProfileUrl(row.uid)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mr-3 text-[12px] font-semibold text-purple hover:underline"
                    >
                      WL profile
                    </a>
                    <button
                      type="button"
                      onClick={() => setOpenUid(open ? null : row.uid)}
                      className="rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple"
                    >
                      {/*
                        "Link", not "Record" or "Add": the admin is pointing at a
                        person WellnessLiving already holds, not creating one
                        here. A label that sounded like creation would invite
                        somebody to look for a "new parent" form that does not
                        exist, and should not.
                      */}
                      {open ? 'Close' : row.relationship_type === null ? 'Link parent' : 'Change link'}
                    </button>
                  </td>
                </tr>

                {open ? (
                  <tr className="border-b border-line bg-purple-50/40">
                    <td colSpan={5} className="px-3 pb-4 pt-1">
                      <MappingForm
                        row={row}
                        options={options}
                        onDone={() => {
                          setOpenUid(null);
                          // The roster is server-rendered, so a refresh is what
                          // makes the saved mapping appear. Re-fetching here
                          // would be a second copy of the page's own query.
                          router.refresh();
                        }}
                      />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MappingForm({
  row,
  options,
  onDone,
}: {
  row: RosterRow;
  options: readonly RelationshipOption[];
  onDone: () => void;
}) {
  const [query, setQuery] = useState('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searched, setSearched] = useState(false);
  const [lastQuery, setLastQuery] = useState('');
  const [chosen, setChosen] = useState<Candidate | null>(null);
  const [type, setType] = useState<string>(row.relationship_type ?? 'parent');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const warning = saveWarning(type, options);

  async function search() {
    setError(null);

    // The route refuses a query under two characters, because an empty one is
    // "list every client we have, with their email addresses". Saying so here
    // is the difference between an instruction and "Nobody matched", which
    // would be a lie - nobody was looked for.
    if (query.trim().length < 2) {
      setCandidates([]);
      setSearched(false);
      setError('Type at least two characters of the parent’s name or email.');
      return;
    }

    const response = await fetch(
      `/api/v1/admin/parent-search?q=${encodeURIComponent(query.trim())}`,
    );
    const body = (await response.json()) as { people?: Candidate[]; error?: { message: string } };
    if (!response.ok) {
      setError(body.error?.message ?? 'The search failed.');
      return;
    }
    setCandidates(body.people ?? []);
    setLastQuery(query.trim());
    setSearched(true);
  }

  async function save() {
    if (chosen === null) {
      setError('Choose the parent first.');
      return;
    }
    setBusy(true);
    setError(null);
    const response = await fetch('/api/v1/admin/parent-mapping', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: row.uid, parent_uid: chosen.uid, relationship_type: type }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message: string } };
      setError(body.error?.message ?? 'The mapping could not be saved.');
      return;
    }
    onDone();
  }

  async function unmap() {
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/v1/admin/parent-mapping?uid=${encodeURIComponent(row.uid)}`,
      { method: 'DELETE' },
    );
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: { message: string } };
      setError(body.error?.message ?? 'The mapping could not be removed.');
      return;
    }
    onDone();
  }

  return (
    <div className="rounded-[12px] border border-line bg-surface p-4 shadow-sm">
      <p className="mb-3 text-[13px] text-ink-soft">
        Open <strong className="font-semibold text-ink">{row.student_name || row.uid}</strong>
        &rsquo;s WellnessLiving profile, read the Relationships section, then find that
        same person here.
      </p>

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[260px] flex-1">
          <label
            htmlFor={`q-${row.uid}`}
            className="mb-1 block text-[12px] font-semibold text-ink-soft"
          >
            Parent&rsquo;s name or email
          </label>
          <input
            id={`q-${row.uid}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void search();
              }
            }}
            placeholder="Name, email address, or a WellnessLiving uid"
            className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
          />
        </div>
        <button
          type="button"
          onClick={() => void search()}
          className="rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-purple shadow-sm transition hover:border-purple"
        >
          Search
        </button>
      </div>

      {searched && candidates.length === 0 ? (
        <p className="mt-3 text-[13px] text-ink-soft">
          Nobody matched &ldquo;{lastQuery}&rdquo;. Try their email address, or the uid from
          their WellnessLiving profile. The parent must already be a WellnessLiving
          client &mdash; if they are not, there is nobody here to point at.
        </p>
      ) : null}

      {candidates.length > 0 ? (
        <ul className="mt-3 max-h-56 divide-y divide-line overflow-y-auto rounded-[10px] border border-line">
          {candidates.map((c) => (
            <li key={c.uid} className="flex items-start gap-2 hover:bg-canvas">
              <label className="flex flex-1 cursor-pointer items-start gap-2 px-3 py-2">
                <input
                  type="radio"
                  name={`parent-${row.uid}`}
                  checked={chosen?.uid === c.uid}
                  onChange={() => setChosen(c)}
                  className="mt-1"
                />
                <span className="text-[13px]">
                  <span className="font-semibold text-ink">{c.full_name || '(no name)'}</span>
                  <span className="ml-2 text-[11px] text-muted">{c.uid}</span>
                  <br />
                  {/* The address is shown BEFORE saving on purpose: a parent whose
                      profile carries no email produces a mapping that looks done
                      and sends nothing. Better found here than at month end. */}
                  <span className={c.email === null ? 'text-red-700' : 'text-muted'}>
                    {c.email ?? 'no email on this profile — lessons would still be held'}
                  </span>
                </span>
              </label>

              {/*
                OUTSIDE the label, deliberately. Inside it, clicking the link
                would also tick the radio - selecting a person as a side effect
                of going to check whether they are the right one, which is the
                opposite of what this link is for.

                And it is the whole point of the link: a search for a common
                surname returns several people, and the only way to tell which
                is this student's parent is to read the Relationships section on
                each profile. Confirming that AFTER saving means a form may
                already have gone to the wrong household.
              */}
              <a
                href={wlProfileUrl(c.uid)}
                target="_blank"
                rel="noreferrer noopener"
                className="shrink-0 px-3 py-2 text-[12px] font-semibold text-purple hover:underline"
              >
                WL profile
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 max-w-xs">
        <label
          htmlFor={`type-${row.uid}`}
          className="mb-1 block text-[12px] font-semibold text-ink-soft"
        >
          Relationship, as WellnessLiving shows it
        </label>
        <select
          id={`type-${row.uid}`}
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {relationshipLabel(o.value)}
              {o.can_sign ? '' : ' — cannot sign'}
            </option>
          ))}
        </select>
      </div>

      {warning.level !== 'none' ? (
        <p
          role="alert"
          className={
            warning.level === 'wrong-direction'
              ? 'mt-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] font-semibold leading-relaxed text-red-800'
              : 'mt-3 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-900'
          }
        >
          {warning.text}
        </p>
      ) : null}

      {error !== null ? (
        <p
          role="alert"
          className="mt-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="rounded-[10px] bg-purple px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-purple-600 disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save link'}
        </button>
        {row.relationship_type !== null ? (
          <button
            type="button"
            onClick={() => void unmap()}
            disabled={busy}
            className="rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-ink-soft shadow-sm transition hover:border-red-300 hover:text-red-700 disabled:opacity-50"
          >
            Remove link
          </button>
        ) : null}
      </div>
    </div>
  );
}
