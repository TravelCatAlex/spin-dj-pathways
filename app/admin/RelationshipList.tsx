"use client";

import type { RelationshipRow } from "../lib/signoff-mapping";
import {
  relationshipLabel,
  removalLeavesNoRecipient,
  wlProfileUrl,
} from "../lib/signoff-mapping";

/**
 * The panel's list of everything recorded for one student (task 043).
 *
 * WHY THIS IS A LIST AND NOT A FIELD. Until 0083 a student held one mapping, so
 * the panel showed one parent and a single "Remove link" at its foot. Recording
 * the father then DELETED the mother - the upsert's conflict target was the
 * student - and the studio asked for both (2 Dec 2026), because WellnessLiving's
 * own Relationships section shows several.
 *
 * REMOVE MOVED ONTO EACH ROW, and that follows directly. One button at the foot
 * of a panel listing three people does not say which one it removes; the only
 * honest place for it is beside the person it removes.
 *
 * NO BADGES, asked for 3 Dec 2026. A purple "Receives the form" pill and a grey
 * "cannot sign" pill sat in the controls column and read as noise: "cannot sign"
 * repeated what the relationship beside the name already said, and the studio
 * did not want the chips.
 *
 * THE ORDER IS THE SERVER'S AND IT DOES NOT MOVE (0084). The rows come back
 * in the order they were recorded, never with the recipient sorted to the top:
 * that made the list rearrange itself under the one button on it that changes
 * which row receives, so the person under the pointer at the moment of the
 * click was not the person who had been there - with Remove in the same column.
 * Nothing here re-sorts them.
 *
 * THE RECIPIENT IS STILL NAMED, as quiet text in the row's own sentence rather
 * than as a tag. Dropping it entirely was the alternative and it loses the
 * answer to the question this panel exists for - "where does this child's
 * sign-off go" - because without it the row that receives and a row that cannot
 * sign look identical: both would show nothing but Remove.
 */
export default function RelationshipList({
  relations,
  loading,
  error,
  busyId,
  onMakeRecipient,
  onRemove,
}: {
  relations: readonly RelationshipRow[];
  loading: boolean;
  error: string | null;
  busyId: string | null;
  onMakeRecipient: (id: string) => void;
  onRemove: (id: string, leavesNoRecipient: boolean) => void;
}) {
  /*
    REDESIGNED 9 Dec 2026. Same rows, same rules, same words - laid out so the
    three facts each row carries (who, what they are to the student, how the
    form reaches them) read in that order instead of running together on one
    line. Nothing here decides anything it did not decide before.
  */
  if (loading) {
    return (
      <p className="mb-3.5 rounded-[12px] border border-line bg-canvas px-3 py-2.5 text-[12px] text-muted">
        Reading what is recorded…
      </p>
    );
  }

  // A FAILED READ IS NOT AN EMPTY LIST. "Nobody is recorded" is the one claim
  // that would send an admin to record a parent who is already there.
  if (error !== null) {
    return (
      <p
        role="alert"
        className="mb-3.5 rounded-[12px] border border-red-200 bg-red-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-red-800"
      >
        What is already recorded could not be read, so nothing is listed. Adding
        someone below would risk recording them twice. {error}
      </p>
    );
  }

  if (relations.length === 0) {
    return (
      <p className="mb-3.5 rounded-[12px] border border-dashed border-line bg-canvas px-3 py-3 text-center text-[12.5px] text-muted">
        Nobody is recorded for this student yet.
      </p>
    );
  }

  return (
    <ul className="mb-3.5 space-y-2">
      {relations.map((r) => {
        const busy = busyId === r.id;
        // Computed per row rather than at the click, so the confirmation the
        // handler shows and the warning under the row cannot disagree.
        const lastWayThrough = removalLeavesNoRecipient(relations, r.id);
        const unreachable = r.parent_email === null || r.parent_email === "";

        return (
          <li
            key={r.id}
            /*
              THE RECIPIENT CARRIES A LEFT EDGE, which is the one piece of
              styling in this list that is not also text. It is not a badge -
              the studio asked those to go on 3 Dec - and it replaces nothing:
              the row still SAYS "receives the form" in its own sentence. It
              exists because a panel can hold four people and the question this
              panel answers is "where does this child's sign-off go", which was
              a phrase in the middle of the third line.
            */
            className={
              r.is_recipient
                ? "flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line border-l-[3px] border-l-purple bg-surface px-3 py-2.5"
                : "flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-line bg-surface px-3 py-2.5"
            }
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                {r.parent_uid === null ? (
                  <span className="text-[13.5px] font-semibold text-ink">
                    {r.parent_name || "(no name given)"}
                  </span>
                ) : (
                  <a
                    href={wlProfileUrl(r.parent_uid)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-[13.5px] font-semibold text-purple hover:underline"
                  >
                    {r.parent_name || "(no name)"}
                  </a>
                )}

                <span className="text-[12px] text-ink-soft">
                  {relationshipLabel(r.relationship_type)}
                </span>

                {/*
                  WHICH KIND OF MAPPING THIS IS, and it has to be visible from
                  here. Since task 046 a typed row can carry a name (0089), so
                  it reads exactly like a WL parent - and the two age
                  differently: a WL parent's address is re-read from their
                  profile every time a form is sent, while this one is a stored
                  copy that nothing will ever update. The only symptom of a
                  stale one is a form nobody receives, so the admin needs to be
                  able to find them deliberately rather than discover them.
                */}
                {r.parent_uid === null ? (
                  <span className="rounded-full bg-canvas px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-muted">
                    typed address
                  </span>
                ) : null}

                {r.is_recipient ? (
                  <span className="text-[12px] font-semibold text-purple">
                    receives the form
                  </span>
                ) : null}
              </div>

              <p
                className={
                  unreachable
                    ? "mt-0.5 truncate text-[12px] text-red-700"
                    : "mt-0.5 truncate text-[12px] text-muted"
                }
              >
                {unreachable ? "no email on their profile" : r.parent_email}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {r.is_recipient ? null : r.can_sign ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onMakeRecipient(r.id)}
                  className="whitespace-nowrap rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Make recipient"}
                </button>
              ) : /*
                  NOTHING AT ALL for a type that cannot sign - no button and, as
                  of 3 Dec 2026, no "cannot sign" label either. The database
                  refuses this through a check constraint, so a button could
                  only ever report that refusal, and the label repeated the
                  relationship already printed beside the name.
                */
              null}

              <button
                type="button"
                disabled={busy}
                onClick={() => onRemove(r.id, lastWayThrough)}
                className="whitespace-nowrap rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold text-ink-soft transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
