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
 * THE RECIPIENT IS MARKED, NOT SORTED INTO SILENCE. Every row says what it is -
 * "Receives the form" on one, a button on the others - because the question an
 * admin opens this panel with is "where does this child's sign-off go", and a
 * list that merely put the answer first would rely on them knowing that.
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
  if (loading) {
    return (
      <p className="mb-3 text-[12px] text-muted">Reading what is recorded…</p>
    );
  }

  // A FAILED READ IS NOT AN EMPTY LIST. "Nobody is recorded" is the one claim
  // that would send an admin to record a parent who is already there.
  if (error !== null) {
    return (
      <p
        role="alert"
        className="mb-3 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800"
      >
        What is already recorded could not be read, so nothing is listed. Adding
        someone below would risk recording them twice. {error}
      </p>
    );
  }

  if (relations.length === 0) {
    return (
      <p className="mb-3 text-[12px] text-muted">
        Nobody is recorded for this student yet.
      </p>
    );
  }

  return (
    <ul className="mb-4 divide-y divide-line rounded-[10px] border border-line bg-surface">
      {relations.map((r) => {
        const busy = busyId === r.id;
        // Computed per row rather than at the click, so the confirmation the
        // handler shows and the warning under the row cannot disagree.
        const lastWayThrough = removalLeavesNoRecipient(relations, r.id);

        return (
          <li
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
          >
            <div className="min-w-0">
              <span className="text-[13px]">
                {r.parent_uid === null ? (
                  <span className="text-ink">
                    {r.parent_name || "(typed address)"}
                  </span>
                ) : (
                  <a
                    href={wlProfileUrl(r.parent_uid)}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-semibold text-purple hover:underline"
                  >
                    {r.parent_name || "(no name)"}
                  </a>
                )}
                <span className="text-muted">
                  {" "}
                  &middot; {relationshipLabel(r.relationship_type)}
                </span>
              </span>
              <br />
              <span
                className={
                  r.parent_email === null || r.parent_email === ""
                    ? "text-[12px] text-red-700"
                    : "text-[12px] text-muted"
                }
              >
                {r.parent_email === null || r.parent_email === ""
                  ? "no email on their profile"
                  : r.parent_email}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {r.is_recipient ? (
                <span className="whitespace-nowrap rounded-full bg-purple px-2.5 py-1 text-[11px] font-bold text-white">
                  Receives the form
                </span>
              ) : r.can_sign ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onMakeRecipient(r.id)}
                  className="whitespace-nowrap rounded-[10px] border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Make recipient"}
                </button>
              ) : (
                /*
                  NO BUTTON AT ALL for a type that cannot sign, rather than a
                  disabled one. The database refuses this through a check
                  constraint, so a button here could only ever report that
                  refusal - offering an action that cannot succeed and then
                  explaining why is worse than not offering it. The type is
                  named beside the person, which is the reason.
                */
                <span className="whitespace-nowrap text-[11px] text-muted">
                  cannot sign
                </span>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => onRemove(r.id, lastWayThrough)}
                className="whitespace-nowrap rounded-[10px] px-2 py-1.5 text-[12px] font-semibold text-red-700 transition hover:underline disabled:opacity-50"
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
