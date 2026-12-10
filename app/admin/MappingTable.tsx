"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";

import type {
  PinnedRow,
  RelationshipOption,
  RelationshipRow,
  RosterRow,
  RosterView,
  RowState,
} from "../lib/signoff-mapping";
import {
  fiSummary,
  heldCount,
  readyTypedParent,
  relationshipLabel,
  relationshipMore,
  saveWarning,
  typedParentReceipt,
  withPinnedRow,
  wlProfileUrl,
} from "../lib/signoff-mapping";
// The same "2026-12-06" -> "6 Dec" the approvals page uses, so one date does
// not read two ways across two screens. Sliced, never parsed through a Date.
import { shortDate } from "../lib/unmapped-students";
import RelationshipList from "./RelationshipList";
import RelationshipSelect from "./RelationshipSelect";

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
  /** Which view the admin is standing on — it decides whether State is shown. */
  readonly view: RosterView;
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
const STATE: Readonly<Record<RowState, { label: string; className: string }>> =
  {
    unmapped: {
      label: "No parent recorded",
      className: "bg-amber-50 text-amber-800",
    },
    held: {
      label: "Cannot sign — held",
      className: "bg-red-50 text-red-700",
    },
    unreachable: {
      label: "No email — held",
      className: "bg-red-50 text-red-700",
    },
    ready: {
      label: "Ready",
      className: "bg-green-50 text-green-700",
    },
  };

/*
  ROOMIER THAN IT WAS (9 Dec 2026): px-3 py-2.5 packed 25 rows of three facts
  each into a wall with nothing for the eye to rest on. An admin works down this
  list for an hour at a time.
*/
const CELL = "px-4 py-3 align-middle text-[13px]";
const HEAD =
  "px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.06em] text-muted";

export default function MappingTable({ roster, options, view }: Props) {
  const router = useRouter();
  const [openUid, setOpenUid] = useState<string | null>(null);

  /*
   * NO "State" COLUMN ON THE LINKED TAB. Every row there is ready - that is what
   * the tab selects for - so the column restated the tab 25 times down the page
   * and told the admin nothing they had not already clicked.
   *
   * The whole column goes, not just the badge: a "State" header standing over a
   * column of empty cells reads as data that failed to load.
   *
   * The one row there that is NOT ready is a link the admin has just removed,
   * pinned in place until they close it (withPinnedRow). It keeps its badge, so
   * the exception is the only thing the column ever says here.
   */
  const stateColumn = view !== 'linked';

  // A row the admin has just saved, kept in place even once the current view
  // stops containing it. See withPinnedRow for why.
  const [pinned, setPinned] = useState<PinnedRow | null>(null);

  // Closing, or turning to another student, releases the pin - and that is the
  // moment the row leaves the view. One pin at a time, so the list never holds
  // two rows that the query no longer returns.
  function openRow(uid: string | null) {
    setPinned(null);
    setOpenUid(uid);
  }

  const rows = withPinnedRow(roster, pinned);

  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line bg-canvas text-left">
            <th scope="col" className={HEAD}>
              Student
            </th>
            <th scope="col" className={HEAD}>
              FI
            </th>
            <th scope="col" className={HEAD}>
              Parent
            </th>
            {stateColumn ? (
              <th scope="col" className={HEAD}>
                State
              </th>
            ) : null}
            <th scope="col" className={HEAD} />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            // Decided by signoff_admin_roster() (0078), so the badge and the
            // count above the table can never disagree.
            const state = row.state;
            // 0090. Zero for a student who is ready, decided in SQL beside the
            // state it depends on - so this badge cannot contradict the one
            // next to it, and cannot send an admin to map a parent who is
            // already mapped.
            const held = heldCount(row.held_lesson_count);
            const open = openUid === row.uid;
            return (
              <Fragment key={row.uid}>
                {/*
                  THE OPEN STUDENT CARRIES A LEFT EDGE as well as a tint. The
                  panel is tall enough to push its own row off the top of the
                  screen, and a 40%-opacity tint is not something you can find
                  again by scrolling.
                */}
                <tr
                  className={`border-b border-line ${open ? "bg-purple-50/50 shadow-[inset_3px_0_0_0_var(--color-purple)]" : "transition hover:bg-canvas"}`}
                >
                  <td className={CELL}>
                    {/*
                      THE UID ON ITS OWN LINE. Beside the name it competed with
                      it at a glance; under it, the name is what you scan and the
                      uid is there when you need to match a WellnessLiving tab.
                    */}
                    <div className="font-semibold leading-tight text-ink">
                      {row.student_name || "(no name)"}
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-muted">
                      {row.uid}
                    </div>
                  </td>
                  <td className={`${CELL} text-[12.5px] text-ink-soft`}>
                    {fiSummary(row.fi_titles)}
                  </td>
                  <td className={CELL}>
                    {row.relationship_type === null ? (
                      /*
                        AN EM DASH MEANS "NOBODY IS RECORDED", and since 0083
                        that is no longer the only way to have no recipient: an
                        admin can remove the one person who received and leave
                        two siblings behind. Saying "no parent recorded" there
                        would send them looking for work already done, so the
                        count speaks instead.
                      */
                      row.relationship_count > 0 ? (
                        <span className="text-[12px] text-ink-soft">
                          {row.relationship_count} recorded
                          <span className="text-muted">
                            {" "}
                            &middot; none receives the form
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted">&mdash;</span>
                      )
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
                          <span className="text-ink">
                            {row.parent_name || "(typed address)"}
                          </span>
                        ) : (
                          <a
                            href={wlProfileUrl(row.parent_uid)}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="font-semibold text-purple hover:underline"
                          >
                            {row.parent_name || "(no name)"}
                          </a>
                        )}
                        <span className="text-muted">
                          {" "}
                          &middot; {relationshipLabel(row.relationship_type)}
                        </span>
                        {/*
                          A COUNT, NOT A LINK. "+2" tells the admin to open the
                          row, which is where the list already is - a link here
                          would be a second route to the same panel and a second
                          thing to keep in step with it. It counts the OTHERS,
                          because this row already names one of them.
                        */}
                        {relationshipMore(row.relationship_count) === "" ? null : (
                          <span
                            className="ml-1.5 rounded-full bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft"
                            title={`${row.relationship_count} relationships recorded; this one receives the form`}
                          >
                            {relationshipMore(row.relationship_count)}
                          </span>
                        )}
                        <br />
                        <span
                          className={
                            row.parent_email === null
                              ? "text-[12px] text-red-700"
                              : "text-[12px] text-muted"
                          }
                        >
                          {row.parent_email ?? "no email on their profile"}
                        </span>
                      </>
                    )}
                  </td>
                  {/*
                    Tied to the header, not to the row's own state. Showing a
                    badge here for the one pinned exception would give that row a
                    cell the header does not have, and every cell after it would
                    sit under the wrong column.

                    A link just removed still reads plainly without it: the
                    Parent column falls back to an em dash and the panel below
                    says so.
                  */}
                  {stateColumn ? (
                    <td className={CELL}>
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${STATE[state].className}`}
                      >
                        {/*
                          A DOT, AND IT ADDS NOTHING AN ADMIN RELIES ON. The
                          label is still the whole message - currentColor means
                          the dot cannot say anything the text does not.
                        */}
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-current opacity-70"
                        />
                        {STATE[state].label}
                      </span>
                      {/*
                        WHAT IS ACTUALLY STUCK BEHIND THIS ROW, and the reason
                        this column is worth reading twice. "No parent
                        recorded" is true of 131 students; it is URGENT for the
                        7 who have attended lessons that cannot be emailed
                        until somebody acts. The state badge cannot say which
                        is which, and an admin working down the list has no
                        other way to tell.

                        Under the badge rather than beside it: the row is
                        already five columns wide, and this is a detail OF the
                        state, not a second state.
                      */}
                      {held === 0 ? null : (
                        <span className="mt-1 block text-[11px] font-semibold text-amber-800">
                          {held === 1 ? "1 lesson waiting" : `${String(held)} lessons waiting`}
                          {typeof row.held_since === "string" && row.held_since !== ""
                            ? ` · since ${shortDate(row.held_since) ?? row.held_since}`
                            : ""}
                        </span>
                      )}
                    </td>
                  ) : null}
                  <td className={`${CELL} whitespace-nowrap text-right`}>
                    <div className="flex items-center justify-end gap-1">
                    {/* The one place this portal points at WellnessLiving. A link
                        for a human to click: nothing is sent, nothing read back. */}
                    <a
                      href={wlProfileUrl(row.uid)}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:bg-canvas hover:text-purple"
                    >
                      WL profile
                    </a>
                    <button
                      type="button"
                      onClick={() => openRow(open ? null : row.uid)}
                      className={
                        open
                          ? "rounded-[10px] border border-purple bg-purple-50 px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition"
                          : "rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple"
                      }
                    >
                      {/*
                        "Link", not "Record" or "Add": the admin is pointing at a
                        person WellnessLiving already holds, not creating one
                        here. A label that sounded like creation would invite
                        somebody to look for a "new parent" form that does not
                        exist, and should not.
                      */}
                      {open
                        ? "Close"
                        : row.relationship_type === null
                          ? "Link parent"
                          : "Change link"}
                    </button>
                    </div>
                  </td>
                </tr>

                {open ? (
                  <tr className="border-b border-line bg-purple-50/40">
                    {/* Follows the header: four columns on the Linked tab, five
                        elsewhere. A fixed 5 would stretch the panel past the
                        table's last column. */}
                    <td colSpan={stateColumn ? 5 : 4} className="bg-purple-50/30 px-4 pb-4 pt-2 shadow-[inset_3px_0_0_0_var(--color-purple)]">
                      <MappingForm
                        row={row}
                        options={options}
                        onClose={() => openRow(null)}
                        onSaved={(saved) => {
                          // Pinned BEFORE the refresh, at the position it holds
                          // now: the refresh is what removes it from this view,
                          // and after it there is no index left to record.
                          if (saved !== null) setPinned({ row: saved, index });
                          // The roster is server-rendered, so a refresh is what
                          // updates the counts and the tabs. Re-fetching here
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
  onSaved,
  onClose,
}: {
  row: RosterRow;
  options: readonly RelationshipOption[];
  /**
   * Refresh the roster behind the panel, WITHOUT closing it, and hand back the
   * student's row as the SERVER now reports it — `null` if the read-back failed,
   * which leaves the refresh as the only update.
   *
   * There is no `onClose`: this form cannot collapse itself. Closing belongs to
   * the row's own button, so there is exactly one way to do it.
   */
  onSaved: (saved: RosterRow | null) => void;
  /**
   * Collapse the panel.
   *
   * THIS REVERSES AN EARLIER DECISION, asked for 3 Dec 2026. A "Done" button
   * sat here once and was removed because it only collapsed the panel - the
   * same thing the row's own Close does - while its name implied it saved, so a
   * click meaning "I am finished" would have discarded an unsaved selection
   * without a word.
   *
   * The name is what was wrong, not the position. The panel is now tall enough
   * to push the row's own Close off the top of the screen, and a control called
   * "Close" cannot be mistaken for one that saves. The duplication is real and
   * accepted: two ways to shut a long panel is a convenience, two ways to shut
   * it where one looks like a save was the bug.
   */
  onClose: () => void;
}) {
  // EVERYTHING RECORDED FOR THIS STUDENT, fetched when the panel opens rather
  // than carried on every roster row: the table shows 25 students and the admin
  // opens one.
  const [relations, setRelations] = useState<RelationshipRow[]>([]);
  const [relationsLoading, setRelationsLoading] = useState(true);
  const [relationsError, setRelationsError] = useState<string | null>(null);
  // Which row of the list is mid-request. Per row, not one flag for the panel,
  // so removing one relationship does not grey out the others.
  const [busyId, setBusyId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searched, setSearched] = useState(false);
  const [lastQuery, setLastQuery] = useState("");
  const [chosen, setChosen] = useState<Candidate | null>(null);
  /**
   * The admin is naming a parent WellnessLiving does not have (task 046).
   *
   * ONE FLAG, NOT TWO FORMS SIDE BY SIDE. The database permits exactly one of
   * parent_uid and parent_email, so a screen that shows both ways at once has
   * to answer "which wins" - and would answer it differently from the check
   * constraint sooner or later. Switching the flag clears the other way's
   * state, so there is no reachable screen where both are filled in.
   */
  const [typing, setTyping] = useState(false);
  const [typedEmail, setTypedEmail] = useState("");
  const [typedFirst, setTypedFirst] = useState("");
  const [typedLast, setTypedLast] = useState("");
  const [type, setType] = useState<string>(row.relationship_type ?? "parent");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const warning = saveWarning(type, options);

  /*
    THE RELATIONSHIP FIELD, DEFINED ONCE AND PLACED TWICE (9 Dec 2026).

    It belongs beside the search, where both are one line tall and a dropdown
    holding one word does not deserve the width of the card. It cannot stay
    there when the typed form is open: that form is five controls tall, and the
    select would be stranded at the top right with a hand's width of empty card
    under it, which is what this panel looked like before today.

    So it sits beside the search while searching, and under the typed card while
    typing. One definition rather than two copies, because two copies of a
    control wired to the same state is how one of them quietly stops being
    wired.
  */
  const relationshipField = (
    <>
      <label
        htmlFor={`type-${row.uid}`}
        className="mb-1 block text-[12px] font-semibold text-ink-soft"
      >
        Relationship in WellnessLiving
      </label>
      {/*
        A LISTBOX, NOT A <select>. The closed control was already made to match
        the name field, but a browser draws the OPEN list itself - the operating
        system's highlight, corners and font - and no CSS reaches it. Beside a
        panel of rounded borders and brand purple it read as a control borrowed
        from another application.

        RelationshipSelect implements the listbox pattern rather than an
        approximation, so the keyboard behaviour, type-to-select and
        screen-reader support a native select gave for free are owned here
        instead of lost. See that file for what it does and does not copy.
      */}
      <RelationshipSelect
        id={`type-${row.uid}`}
        value={type}
        options={options}
        onChange={(next) => {
          setType(next);
          clearReceipt();
        }}
      />
    </>
  );

  /**
   * Start a new entry: the last receipt stops being true the moment the admin
   * begins typing the next person, and a stale green message above a form they
   * are filling in reads as confirmation of what they are doing now.
   */
  function clearReceipt() {
    if (saved !== null) setSaved(null);
    if (error !== null) setError(null);
  }

  /**
   * Switch to typing the parent in, or back to searching for them.
   *
   * EACH DIRECTION DROPS THE OTHER'S ANSWER, deliberately. Leaving a chosen
   * person set while the typed form is open would send both to a route that
   * refuses both, and - worse - would do it over a selection the admin can no
   * longer see. Leaving a typed address behind when they go back to searching
   * is the same mistake pointing the other way.
   */
  function startTyping() {
    clearReceipt();
    setTyping(true);
    setChosen(null);
    setCandidates([]);
    setSearched(false);
  }

  function stopTyping() {
    clearReceipt();
    setTyping(false);
    setTypedEmail("");
    setTypedFirst("");
    setTypedLast("");
  }

  async function search() {
    setError(null);

    // The route refuses a query under two characters, because an empty one is
    // "list every client we have, with their email addresses". Saying so here
    // is the difference between an instruction and "Nobody matched", which
    // would be a lie - nobody was looked for.
    if (query.trim().length < 2) {
      setCandidates([]);
      setSearched(false);
      setError("Type at least two characters of the parent’s name or email.");
      return;
    }

    const response = await fetch(
      `/api/v1/admin/parent-search?q=${encodeURIComponent(query.trim())}`,
    );
    const body = (await response.json()) as {
      people?: Candidate[];
      error?: { message: string };
    };
    if (!response.ok) {
      setError(body.error?.message ?? "The search failed.");
      return;
    }
    setCandidates(body.people ?? []);
    setLastQuery(query.trim());
    setSearched(true);
    // THE OLD SELECTION BELONGED TO THE OLD RESULTS. Keeping it across a search
    // left Save link pointing at somebody the admin could no longer see chosen
    // - and, when the new search matched nobody, at somebody who was not on
    // screen at all. Reported 3 Dec 2026.
    setChosen(null);
  }

  // Fetched once per opened panel. `row.uid` is the dependency rather than
  // nothing, because the pinned-row behaviour can swap which student this form
  // is for without unmounting it.
  useEffect(() => {
    let abandoned = false;
    setRelationsLoading(true);
    setRelationsError(null);

    void (async () => {
      try {
        const response = await fetch(
          `/api/v1/admin/parent-mapping?uid=${encodeURIComponent(row.uid)}`,
        );
        const body = (await response.json()) as {
          relations?: RelationshipRow[];
          error?: { message: string };
        };
        if (abandoned) return;
        if (!response.ok) {
          setRelationsError(body.error?.message ?? "The list could not be read.");
        } else {
          setRelations(body.relations ?? []);
        }
      } catch (cause) {
        if (!abandoned) setRelationsError((cause as Error).message);
      } finally {
        if (!abandoned) setRelationsLoading(false);
      }
    })();

    return () => {
      abandoned = true;
    };
  }, [row.uid]);

  async function save() {
    // WHO IS BEING SAVED, AND HOW THEY WERE NAMED, decided once here rather
    // than at each of the three places below that need it. The two branches
    // produce the same two things - a body and a line to show the admin - so
    // the rest of this function does not care which way was used.
    let naming: { body: Record<string, string>; who: string };

    if (typing) {
      const ready = readyTypedParent({
        email: typedEmail,
        firstName: typedFirst,
        lastName: typedLast,
      });
      // The SAME check the route runs, so the message is the same whichever
      // door the request came through - and the admin reads it without a round
      // trip.
      if (!ready.ok) {
        setError(ready.problem);
        return;
      }
      naming = {
        body: {
          uid: row.uid,
          parent_email: ready.typed.email,
          parent_first_name: ready.typed.firstName,
          parent_last_name: ready.typed.lastName,
          relationship_type: type,
        },
        who: typedParentReceipt(ready.typed),
      };
    } else {
      if (chosen === null) {
        setError("Choose the parent first.");
        return;
      }
      naming = {
        body: {
          uid: row.uid,
          parent_uid: chosen.uid,
          relationship_type: type,
        },
        who: chosen.full_name || chosen.uid,
      };
    }

    setBusy(true);
    setError(null);
    const response = await fetch("/api/v1/admin/parent-mapping", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(naming.body),
    });
    setBusy(false);
    const body = (await response.json()) as {
      row?: RosterRow | null;
      relations?: RelationshipRow[] | null;
      error?: { message: string };
    };
    if (!response.ok) {
      setError(body.error?.message ?? "The mapping could not be saved.");
      return;
    }

    // THE PANEL STAYS OPEN, AND SO DOES THE ROW. Closing used to be the moment
    // the work disappeared: the student stops needing attention the instant the
    // parent is recorded, so the next render of that view correctly does not
    // contain them. The receipt below is the confirmation, the row is pinned at
    // its position by the caller, and the counts update behind it.
    setSaved(`${naming.who} saved as ${relationshipLabel(type)}.`);
    setCandidates([]);
    setSearched(false);
    setQuery("");
    // The typed form closes with the save, like the search results clear with
    // it: an address left in the fields reads as the next person half-entered,
    // and pressing Save again would ask the database to record the same
    // address twice.
    if (typing) stopTyping();
    // Cleared with the list it came from. Leaving it set meant the next Save
    // link re-submitted the person just saved, which the database refuses as a
    // duplicate - the admin saw "already recorded" about somebody they had not
    // selected and could not see.
    setChosen(null);
    // BACK TO THE DEFAULT, so the amber warning goes with the save it was
    // about. It is computed from `type` alone, so leaving the dropdown on
    // "Spouse" left "this student's lessons will be held" sitting under a green
    // "Tara Deegan saved as Spouse" - two messages about one save, contradicting
    // each other. Reported 3 Dec 2026.
    setType("parent");
    // The server's list, not one patched together here. The new row may have
    // taken the recipient flag (0083's trigger gives it to an eligible type
    // when the student has none), and deciding that in the browser would be a
    // second copy of a rule that already exists in SQL.
    if (body.relations !== undefined && body.relations !== null) {
      setRelations(body.relations);
    }
    onSaved(body.row ?? null);
  }

  /**
   * Remove ONE relationship, named by its id.
   *
   * This used to be `unmap()`, which deleted by `uid` - correct while a student
   * held one row, and since 0083 it would remove every relationship they have.
   *
   * THE CONFIRMATION IS ONLY FOR THE RECIPIENT, and only when nobody else can
   * take over. That is the removal whose consequence is invisible from the
   * panel: the student simply stops receiving sign-off forms, and nothing says
   * so until a lesson does not arrive. Asking on every removal would train the
   * admin to click through the one that matters.
   */
  async function removeOne(id: string, leavesNoRecipient: boolean) {
    if (
      leavesNoRecipient &&
      !window.confirm(
        "This relationship receives the sign-off form, and no one else can " +
          "take it on. Removing it leaves the student held - no form will be " +
          "sent until somebody is made the recipient. Remove anyway?",
      )
    ) {
      return;
    }

    setBusyId(id);
    setError(null);
    const response = await fetch(
      `/api/v1/admin/parent-mapping?id=${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    setBusyId(null);
    const body = (await response.json()) as {
      row?: RosterRow | null;
      relations?: RelationshipRow[] | null;
      error?: { message: string };
    };
    if (!response.ok) {
      setError(body.error?.message ?? "The relationship could not be removed.");
      return;
    }
    if (body.relations !== undefined && body.relations !== null) {
      setRelations(body.relations);
    }
    // Pinned for the same reason a save is: removing a link from the "Linked"
    // view makes the student need attention again, so that view stops
    // containing them and the row would vanish mid-confirmation.
    setSaved("Relationship removed.");
    onSaved(body.row ?? null);
  }

  /**
   * Move the sign-off to a different relationship.
   *
   * ONE REQUEST, not "clear that one then set this one". Those are one decision
   * and two requests would leave a student with no recipient if the second
   * failed - `signoff_set_recipient` does both in one transaction.
   */
  async function makeRecipient(id: string) {
    setBusyId(id);
    setError(null);
    const response = await fetch("/api/v1/admin/parent-mapping", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, uid: row.uid }),
    });
    setBusyId(null);
    const body = (await response.json()) as {
      row?: RosterRow | null;
      relations?: RelationshipRow[] | null;
      error?: { message: string };
    };
    if (!response.ok) {
      setError(body.error?.message ?? "The recipient could not be changed.");
      return;
    }
    if (body.relations !== undefined && body.relations !== null) {
      setRelations(body.relations);
    }
    setSaved("The sign-off form now goes to this person.");
    onSaved(body.row ?? null);
  }

  return (
    <div className="rounded-[14px] border border-line bg-surface p-4 shadow-sm">
      {/*
        A TITLED PANEL (9 Dec 2026). It opened with a sentence and nothing else,
        so a tall panel - a list, a form, a warning and a receipt - had no
        heading to tell you whose it was once the row above had scrolled off.
        The student's name is now the heading, and the instruction sits under it
        as the subtitle it always was.
      */}
      <div className="mb-3.5 border-b border-line pb-3">
        <h3 className="text-[15px] font-bold leading-tight text-ink">
          {row.student_name || row.uid}
        </h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
          Open their WellnessLiving profile, read the Relationships section,
          then record each person here.
        </p>
      </div>

      {/*
        THE LIST COMES FIRST, the form that adds to it second. An admin opening
        this panel is answering "what does WL show for this child, and does it
        match?" - they read before they type. Putting the search at the top
        invited them to record somebody who was already there.
      */}
      <RelationshipList
        relations={relations}
        loading={relationsLoading}
        error={relationsError}
        busyId={busyId}
        onMakeRecipient={(id) => void makeRecipient(id)}
        onRemove={(id, leavesNoRecipient) => void removeOne(id, leavesNoRecipient)}
      />

      {/*
        ONE COLUMN, READ TOP TO BOTTOM: who, then what relationship, then save.
        (Redesigned 9 Dec 2026.)

        IT WAS TWO COLUMNS, 2:1 - the name field beside the relationship - and
        that held while both were one line tall. The typed-parent form broke it:
        it is five controls tall and lives in the left column, so the
        relationship select was left stranded at the top right with a hand's
        width of empty card beneath it, and the eye had to travel back up to
        find it after filling the form in.

        Stacking also matches the order the admin thinks in. They identify a
        person first - by searching, or by typing one WL does not have - and
        only then say what that person is to the student. Side by side, the two
        read as equal halves of one question; stacked, they read as two steps.

        The block is tinted and bordered so it reads as "the form", distinct
        from the list of people above it, which is the other half of this panel.
      */}
      <div className="rounded-[12px] border border-line bg-canvas p-3.5">
        {/*
          THE TWO WAYS TO NAME A PARENT ARE BOTH ON SCREEN, BEFORE EITHER IS
          USED (asked for 9 Dec 2026).

          The typed route arrived as a one-line link under the search box -
          "Not a WellnessLiving client? Type their name and email instead" - in
          muted 12px, below the fold of the eye's path from the field to the
          Search button. An admin who had never been told it existed would not
          find it, which for this feature is the whole game: the studio was
          creating WellnessLiving profiles nobody needed precisely because the
          alternative was invisible.

          A SEGMENTED CONTROL, NOT TWO BUTTONS. The two routes are mutually
          exclusive - the database permits parent_uid OR parent_email, never
          both - and a segmented control is the shape that says "pick one of
          these" rather than "do one of these". It also shows which one you are
          on, which the link could not: with the typed form open there was
          nothing saying why the search had gone.

          It changes nothing about what either route does. The buttons call
          startTyping and stopTyping, the same two functions the link called.
        */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted">
            Add someone
          </p>

          <div
            role="group"
            aria-label="How to name the parent"
            className="flex rounded-[10px] border border-line bg-surface p-0.5"
          >
            <button
              type="button"
              onClick={stopTyping}
              aria-pressed={!typing}
              className={
                !typing
                  ? "rounded-[8px] bg-purple px-3 py-1.5 text-[12px] font-bold text-white"
                  : "rounded-[8px] px-3 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:text-purple"
              }
            >
              Search WellnessLiving
            </button>
            <button
              type="button"
              onClick={startTyping}
              aria-pressed={typing}
              className={
                typing
                  ? "rounded-[8px] bg-purple px-3 py-1.5 text-[12px] font-bold text-white"
                  : "rounded-[8px] px-3 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:text-purple"
              }
            >
              {/*
                "Add manually", not "Type name and email" (9 Dec 2026). The
                button named the fields it opens, which made it the odd one of
                the pair: the other says what it searches, not what you type
                into it. "Add" also echoes the heading beside it, so the two
                read as one instruction - add someone, manually.
              */}
              Add manually
            </button>
          </div>
        </div>
        {/*
          A GRID, NOT A FLEX ROW, AND THAT IS WHAT MAKES BOTH THINGS POSSIBLE
          (9 Dec 2026). The search and the relationship share one line, 2:1 -
          across the whole card the search field read as though it wanted a
          paragraph, when what goes in it is a name.

          But the typed-parent form cannot sit in a 2fr column: it is five
          controls tall, and the relationship select beside it was stranded at
          the top right over a hand's width of empty card. A grid lets each
          child say where it goes, so the search keeps column one, the
          relationship keeps column two of the same row, the results stay under
          the field that produced them, and the typed form spans both columns
          with the relationship following underneath it.
        */}
        <div className="md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-x-3">
          {/*
            THE SEARCH GOES AWAY WHILE THE TYPED FORM IS OPEN (9 Dec 2026).
            Leaving it on screen offered two ways to name one parent at the same
            moment, and only one of them could be saved - the database permits
            exactly one of parent_uid and parent_email. A field that is visible,
            empty and ignored reads as a field you forgot to fill in, and an
            admin who typed into it and pressed Search would have watched their
            typed entry be cleared by the result.

            The way back is inside the amber box, next to the thing it replaces,
            rather than being a third control to notice.
          */}
          {!typing ? (
            <div className="md:col-start-1 md:row-start-1">
              <label
                htmlFor={`q-${row.uid}`}
                className="mb-1 block text-[12px] font-semibold text-ink-soft"
              >
                Parent&rsquo;s name or email
              </label>
              <div className="flex gap-2">
                <input
                  id={`q-${row.uid}`}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    clearReceipt();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void search();
                    }
                  }}
                  placeholder="Name, email address, or a WellnessLiving uid"
                  className="min-w-0 flex-1 rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
                />
                <button
                  type="button"
                  onClick={() => void search()}
                  className="shrink-0 rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-purple shadow-sm transition hover:border-purple"
                >
                  Search
                </button>
              </div>
            </div>
          ) : null}

          {!typing ? (
            <div className="mt-3 md:col-start-2 md:row-start-1 md:mt-0">
              {relationshipField}
            </div>
          ) : null}

          {/*
            THE RESULTS BELONG TO THE FIELD THAT PRODUCED THEM, so they sit
            inside this column and end where the Search button ends. Spanning
            the whole card put a list of people underneath the relationship
            dropdown, which reads as though the two are related - and the
            dropdown applies to whichever person you pick, not to the list.
          */}
          {/*
            THE DEAD END IS NOW THE DOOR. This message used to finish "if they
            are not, there is nobody here to point at" - true of the search, and
            the end of the road for the admin reading it: that student's lessons
            stayed held with nothing they could do. The typed fallback has been
            in the schema since 0075 and unreachable from here until task 046.
          */}
          {searched && candidates.length === 0 && !typing ? (
            <div className="mt-3 text-[13px] text-ink-soft md:col-start-1">
              <p>
                Nobody matched &ldquo;{lastQuery}&rdquo;. Try their email address,
                or the uid from their WellnessLiving profile.
              </p>
              <p className="mt-2">
                If this parent is not a WellnessLiving client at all, there is
                nobody here to point at &mdash;{" "}
                <button
                  type="button"
                  onClick={startTyping}
                  className="font-semibold text-purple hover:underline"
                >
                  record them by email address instead
                </button>
                .
              </p>
            </div>
          ) : null}

          {/*
            THE FOOTNOTE LINK THAT USED TO LIVE HERE IS GONE (9 Dec 2026). It
            said "Not a WellnessLiving client? Type their name and email
            instead" in muted 12px and was the only standing way in. The
            segmented control at the top of this block now says it in a shape
            that cannot be read as a footnote, and two controls doing one thing
            is how one of them drifts.

            The offer inside the no-match message above stays: that one is not a
            duplicate but an answer to what just happened, at the moment it
            happens.
          */}

          {/*
            THE TYPED FALLBACK. Three fields, one of them required.

            ONE AMBER THING IN IT, NOT FOUR (9 Dec 2026). It was an amber panel
            holding amber text holding an amber warning, so the sentence that
            matters - this address is a copy nothing will update - carried no
            more weight than the heading above it. The box is ordinary surface
            now, with a titled header strip, and the amber is spent on the
            warning alone.
          */}
          {typing ? (
            /*
              NO overflow-hidden ON THIS CARD, AND THAT IS A BUG FIX, NOT A
              STYLE (9 Dec 2026).

              It had it for one morning, to clip the header strip's fill to the
              rounded corners. Opening the relationship dropdown then emptied
              the card: the listbox is absolutely positioned and hangs below the
              select, an overflow:hidden box counts an abs-positioned descendant
              inside it toward its SCROLLABLE overflow, and the component
              focuses the list when it opens. The browser scrolled the nearest
              scrollable ancestor - this card - to bring the focused list into
              view, which pushed all four fields up out of a box with no
              scrollbar to bring them back.

              overflow:hidden is not "don't paint outside me"; it is "scroll me
              instead, silently". Any popup inside a clipped box is this bug.
              The header strip rounds its own top corners instead.
            */
            <div className="mt-3 rounded-[10px] border border-line bg-surface md:col-span-2">
              {/*
                NO "Search WellnessLiving instead" LINK IN THIS HEADER ANY MORE.
                The segmented control sits directly above this card and already
                shows which route is active; a second way back, three inches
                below the first, is a second thing to keep in step with it.
              */}
              <div className="rounded-t-[9px] border-b border-line bg-canvas px-3 py-2">
                <p className="text-[12px] font-bold text-ink">
                  A parent with no WellnessLiving profile
                </p>
              </div>
              <div className="px-3 pb-3 pt-2.5">

              {/*
                SAID PLAINLY, BECAUSE THE ADMIN IS TAKING ON A JOB. Every other
                address on this page is read live from WellnessLiving every time
                a form is sent, so it cannot go stale. This one is a copy WL does
                not own: if the family changes it, nothing in this system will
                ever learn, and the only symptom is a form nobody receives.
              */}
              <p className="flex gap-2 rounded-[8px] bg-amber-50 px-2.5 py-2 text-[12px] leading-relaxed text-amber-900">
                <span aria-hidden="true" className="font-bold">
                  !
                </span>
                <span>
                  This address is stored here, not read from WellnessLiving, so
                  nothing will update it if the family changes it. Prefer the
                  search whenever WellnessLiving has the person.
                </span>
              </p>

              <div className="mt-3 flex flex-wrap gap-3">
                <div className="min-w-[140px] flex-1">
                  <label
                    htmlFor={`tf-${row.uid}`}
                    className="mb-1 block text-[12px] font-semibold text-ink-soft"
                  >
                    First name
                  </label>
                  <input
                    id={`tf-${row.uid}`}
                    value={typedFirst}
                    onChange={(e) => {
                      setTypedFirst(e.target.value);
                      clearReceipt();
                    }}
                    placeholder="Tara"
                    className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
                  />
                </div>
                <div className="min-w-[140px] flex-1">
                  <label
                    htmlFor={`tl-${row.uid}`}
                    className="mb-1 block text-[12px] font-semibold text-ink-soft"
                  >
                    Last name
                  </label>
                  <input
                    id={`tl-${row.uid}`}
                    value={typedLast}
                    onChange={(e) => {
                      setTypedLast(e.target.value);
                      clearReceipt();
                    }}
                    placeholder="Deegan"
                    className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
                  />
                </div>
              </div>

              {/*
                THE SECOND ROW IS EMAIL AND RELATIONSHIP (9 Dec 2026). First
                and last name already shared a row, so the card read as two tidy
                halves and then two full-width controls under them, with the
                relationship select marooned below the card entirely. Four
                fields, two rows, one shape.

                HALVES, NOT 2:1. It was 2:1 for an afternoon, on the reasoning
                that an address is longer than a word from a list of ten - but
                that put the four fields on two different grids, and two columns
                that almost line up read as a mistake where two that do not line
                up at all would read as a choice. The same flex-1 and the same
                140px floor as the row above, so the edges meet.
              */}
              <div className="mt-2 flex flex-wrap gap-3">
                <div className="min-w-[140px] flex-1">
                <label
                  htmlFor={`te-${row.uid}`}
                  className="mb-1 block text-[12px] font-semibold text-ink-soft"
                >
                  Email address
                </label>
                <input
                  id={`te-${row.uid}`}
                  type="email"
                  value={typedEmail}
                  onChange={(e) => {
                    setTypedEmail(e.target.value);
                    clearReceipt();
                  }}
                  onKeyDown={(e) => {
                    // Enter saves here, where in the search field it searches.
                    // Both do the obvious thing for the field they are in.
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void save();
                    }
                  }}
                  placeholder="parent@example.com"
                  className="w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-[13px] text-ink outline-none focus:border-purple"
                />
                </div>

                <div className="min-w-[140px] flex-1">{relationshipField}</div>
              </div>

              {/*
                NO LINE SAYING WHICH FIELD IS REQUIRED. It sat here until 9 Dec
                2026 and was cut as noise: three labelled fields under a heading
                that already explains itself did not need a fourth sentence, and
                it was the second amber paragraph in one small box - which made
                the first one, the warning that actually matters, read as more of
                the same.

                The rule it stated is still enforced, and still explained where
                it is enforced: Save stays disabled until an address is typed,
                and `readyTypedParent` refuses an empty one with a sentence.
              */}
              </div>
            </div>
          ) : null}

          {candidates.length > 0 ? (
            <ul className="mt-3 max-h-56 divide-y divide-line overflow-y-auto rounded-[10px] border border-line md:col-start-1">
              {candidates.map((c) => (
                <li key={c.uid} className="flex items-start gap-2 hover:bg-canvas">
                  <label className="flex flex-1 cursor-pointer items-start gap-2 px-3 py-2">
                    <input
                      type="radio"
                      name={`parent-${row.uid}`}
                      checked={chosen?.uid === c.uid}
                      onChange={() => {
                        setChosen(c);
                        // Choosing a WL client IS the other way of naming the
                        // parent. Leaving the typed form open beside a ticked
                        // radio would offer the admin two answers to one
                        // question, and only one of them can be saved.
                        if (typing) stopTyping();
                      }}
                      className="mt-1"
                    />
                    <span className="text-[13px]">
                      <span className="font-semibold text-ink">
                        {c.full_name || "(no name)"}
                      </span>
                      <span className="ml-2 text-[11px] text-muted">{c.uid}</span>
                      <br />
                      {/* The address is shown BEFORE saving on purpose: a parent whose
                          profile carries no email produces a mapping that looks done
                          and sends nothing. Better found here than at month end. */}
                      <span
                        className={c.email === null ? "text-red-700" : "text-muted"}
                      >
                        {c.email ??
                          "no email on this profile — lessons would still be held"}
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
        </div>

        {/*
          THE RELATIONSHIP IS NEVER OUT HERE ANY MORE (9 Dec 2026). It sat under
          the typed card for one afternoon, which was better than beside it but
          still left the card's own last row half empty with the field that
          finishes it floating below. Both routes now carry it inline: beside
          the search, or beside the email address.
        */}
      </div>

      {warning.level !== "none" ? (
        <p
          role="alert"
          className={
            warning.level === "wrong-direction"
              ? "mt-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] font-semibold leading-relaxed text-red-800"
              : "mt-3 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-900"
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

      {saved !== null ? (
        <p
          role="status"
          className="mt-3 rounded-[10px] border border-green-200 bg-green-50 px-3 py-2.5 text-[13px] font-semibold text-green-800"
        >
          {saved}
        </p>
      ) : null}

      {/*
        THE ACTIONS SIT BELOW A RULE (9 Dec 2026), so the panel ends where the
        buttons are rather than trailing off. Save is the only filled control in
        the panel and Close is outlined beside it: before, both were the same
        weight, and in a panel of five other bordered controls neither looked
        like the thing you came to press.
      */}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
        <button
          type="button"
          onClick={() => void save()}
          // DISABLED UNTIL SOMEBODY IS CHOSEN, rather than relying on save()'s
          // own guard. The guard answers "Choose the parent first", which is
          // the right words for an empty form - but the bug it was papering
          // over was the opposite one, a selection that WAS set and invisible.
          // A button that cannot be pressed says what is missing before the
          // click rather than after it.
          // DISABLED UNTIL THE PARENT IS NAMED EITHER WAY. `chosen === null`
          // alone kept the button dead through the whole typed path, which has
          // no selection to make and never will.
          disabled={busy || (typing ? typedEmail.trim() === "" : chosen === null)}
          className="rounded-[10px] bg-purple px-4 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-purple-600 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save link"}
        </button>
        {/*
          NO "Remove link" HERE ANY MORE. One button at the foot of a panel
          listing three people does not say which one it removes, and before
          0083 it did not have to - there was only ever one. Removal now sits on
          each row of the list above, beside the person it removes.
        */}
        {/*
          "Close", NOT "Done". Done reads as "save and finish" beside a Save
          button, and this saves nothing - it collapses the panel, exactly as
          the row's own Close does. The list above can run to several people, so
          the row's button is often scrolled away by the time the admin has
          finished reading.
        */}
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="rounded-[10px] border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-ink-soft shadow-sm transition hover:border-purple hover:text-purple disabled:opacity-50"
        >
          Close
        </button>
      </div>
    </div>
  );
}
