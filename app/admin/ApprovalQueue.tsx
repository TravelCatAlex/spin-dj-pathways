'use client';

import { useState } from 'react';

import { sendIntent } from '../lib/send-confirmation';
import type { AwaitingLesson } from '../lib/signoff-service';
import { daysWaiting, waitingLabel } from '../lib/waiting-age';

/**
 * The approval queue's one interactive part: a row, and a Send button.
 *
 * DELIBERATELY PLAIN. No bulk approve, no filters, no search, no sorting. This
 * is a temporary testing-phase screen, and everything added here is something
 * somebody has to remove when the phase ends. A bulk "approve all" in particular
 * would defeat the thing the gate is for - a person looking at each one.
 *
 * WHAT IT DOES WITH A FAILURE. Approving and sending are two steps, and the
 * first is the one that counts: once the POST answers `approved: true` the
 * lesson will go out whether or not the immediate send worked. So a row that was
 * approved but not sent says exactly that, in those words, and leaves the row in
 * place - telling the admin "failed" would invite them to click again, which is
 * harmless but tells them the wrong thing about their own studio.
 *
 * A REFUSAL IS NOT A FAILURE EITHER. If the service says the lesson is no longer
 * attended, or no longer has a parent who may sign, the row is gone from the
 * queue and saying so is the useful answer.
 */

type RowState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'sending' }
  /** `to` is the address an admin typed, or null for the mapped parent. */
  | { readonly kind: 'sent'; readonly to: string | null }
  /** Approved; the email did not leave in this click. The release pass will send it. */
  | { readonly kind: 'queued'; readonly reason: string }
  /** The service refused this lesson outright - it should not be sent at all. */
  | { readonly kind: 'refused'; readonly detail: string }
  /**
   * The click never became a request: a malformed address, or nobody to send to.
   * NOT 'refused' and NOT 'error' - nothing has happened yet and the row is
   * still sendable, so it must not be disabled the way a sent row is.
   */
  | { readonly kind: 'blocked'; readonly detail: string }
  | { readonly kind: 'error'; readonly detail: string };

/** The service's own words, in the admin's. */
const REFUSAL: Readonly<Record<string, string>> = {
  'not-due': 'Already sent, or already approved by somebody else.',
  'not-attended': 'WellnessLiving no longer marks this lesson attended, so nothing was sent.',
  'no-parent': 'There is no longer a mapped parent who may sign. Map one first.',
  'missing-detail': 'A detail the form needs is missing from this lesson.',
  // Only reachable from a stale page: the field is not drawn when the service
  // says it is not allowed. Worth a sentence anyway, because the alternative is
  // an admin staring at a refusal with no word for it.
  'override-not-allowed':
    'Sending to a chosen address is switched off on the service, so nothing was sent — not to that address, and not to the parent either.',
};

const QUEUED: Readonly<Record<string, string>> = {
  'not-configured': 'the service is not reachable from here yet',
  unreachable: 'the service did not answer',
  failed: 'the service could not send it',
};

function describe(state: RowState): { text: string; tone: string } | null {
  switch (state.kind) {
    case 'sent':
      return {
        text:
          state.to === null ? 'Sent to the parent.' : `Sent to ${state.to}, not to the parent.`,
        tone: 'text-green-700',
      };
    case 'queued':
      return {
        text: `Approved — ${QUEUED[state.reason] ?? 'it did not go out just now'}. It will be emailed on the next pass; nothing to click again.`,
        tone: 'text-ink-soft',
      };
    case 'refused':
      return { text: state.detail, tone: 'text-ink-soft' };
    case 'blocked':
      return { text: state.detail, tone: 'text-red-800' };
    case 'error':
      return { text: state.detail, tone: 'text-red-800' };
    default:
      return null;
  }
}

export default function ApprovalQueue({
  lessons,
  allowTestRecipient = false,
  asOf = null,
}: {
  lessons: readonly AwaitingLesson[];
  /** Drawn only when the service allows it; defaulted off, never guessed on. */
  allowTestRecipient?: boolean;
  /**
   * Today, in the studio's timezone, from the service. Null means no age is
   * drawn at all - this component must never reach for its own clock, which in
   * the browser is the ADMIN's and in the server render is the host's, and
   * neither is the studio's. See `../lib/waiting-age`.
   */
  asOf?: string | null;
}) {
  const [states, setStates] = useState<Readonly<Record<string, RowState>>>({});
  /** What is typed in each row's "Send to instead" box. Empty means the parent. */
  const [addresses, setAddresses] = useState<Readonly<Record<string, string>>>({});

  const set = (id: string, state: RowState) =>
    setStates((prev) => ({ ...prev, [id]: state }));

  async function send(lesson: AwaitingLesson) {
    const id = lesson.id;

    // THE LAST GATE, AND IT ASKS BEFORE IT ACTS. Everything after this line is
    // irreversible: once the route answers `approved: true` the lesson is going
    // out, by this click or by the hourly release pass. The dialog names the
    // ADDRESS, because "Send" and "Send to that address" on a button tell an
    // admin what kind of send it is and not who receives it.
    const intent = sendIntent(lesson, addresses[id] ?? '');
    if (intent.kind === 'blocked') {
      set(id, { kind: 'blocked', detail: intent.reason });
      return;
    }
    // Cancel leaves the row exactly as it was - idle, still typed in, still
    // sendable. A cancelled click must not look like something that happened.
    if (!window.confirm(intent.message)) {
      set(id, { kind: 'idle' });
      return;
    }

    // From the intent, not read again from state: the admin agreed to THAT
    // address, and re-reading the box here is how a confirmed send and an
    // actual send come to disagree.
    const to = intent.to ?? '';
    set(id, { kind: 'sending' });
    try {
      const response = await fetch('/api/v1/admin/signoff-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Only when there is something to send: an absent `to` is the ordinary
        // approval, and the route reads blank the same way.
        body: JSON.stringify(to === '' ? { id } : { id, to }),
      });
      const body = (await response.json()) as {
        approved?: boolean;
        sent?: boolean;
        send_reason?: string | null;
        send_kind?: string | null;
        error?: string;
      };

      if (!response.ok || body.approved !== true) {
        set(id, {
          kind: 'error',
          detail: body.error ?? 'The approval was not recorded, so nothing was sent.',
        });
        return;
      }
      if (body.sent === true) {
        set(id, { kind: 'sent', to: to === '' ? null : to });
        return;
      }
      if (body.send_reason === 'refused') {
        const kind = body.send_kind ?? '';
        set(id, {
          kind: 'refused',
          detail: REFUSAL[kind] ?? 'The service would not send this lesson.',
        });
        return;
      }
      set(id, { kind: 'queued', reason: body.send_reason ?? 'failed' });
    } catch {
      // The approval may well have been recorded before the connection dropped,
      // so this does NOT claim nothing happened.
      set(id, {
        kind: 'error',
        detail: 'The browser could not reach the portal. Reload to see whether it was approved.',
      });
    }
  }

  return (
    <div className="overflow-hidden rounded-[16px] border border-line bg-surface shadow-sm">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line bg-canvas text-left">
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Lesson</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Student</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Goes to</th>
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">Form</th>
            {allowTestRecipient ? (
              <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft">
                Send to instead
              </th>
            ) : null}
            <th className="px-3 py-2 text-[12px] font-semibold text-ink-soft" />
          </tr>
        </thead>
        <tbody>
          {lessons.map((lesson) => {
            const state = states[lesson.id] ?? { kind: 'idle' };
            const note = describe(state);
            const waiting = waitingLabel(
              daysWaiting(lesson.lesson_date_iso ?? null, asOf),
            );
            const done = state.kind === 'sent' || state.kind === 'refused';
            /**
             * A BLOCKED CLICK IS A PROBLEM WITH THE FIELD, so it is drawn under
             * the field - not under the button with the send outcomes, where it
             * sat a column away from the box the admin has to correct. Every
             * other state describes what happened to the SEND, and those stay
             * with the button.
             *
             * Unless the field is not drawn at all: with the override off, the
             * only way to be blocked is an unmapped parent, and that message
             * still has to appear somewhere.
             */
            const atField = allowTestRecipient && state.kind === 'blocked';
            const errorId = `send-error-${lesson.id}`;
            return (
              <tr key={lesson.id} className="border-b border-line align-top last:border-b-0">
                <td className="px-3 py-3">
                  <span className="block text-[13px] font-semibold text-ink">
                    {lesson.lesson_date ?? 'Date unknown'}
                  </span>
                  <span className="block text-[12px] text-ink-soft">
                    {lesson.lesson_time ?? ''} · {lesson.course_code}
                  </span>
                  <span className="block text-[11px] text-muted">
                    {lesson.teacher_name ?? 'Teacher unknown'}
                    {lesson.fi_title === null ? '' : ` · ${lesson.fi_title}`}
                  </span>
                  {/* HOW LONG IT HAS SAT HERE, which the date alone does not
                      say: an admin reading "December 6" has to know today's
                      date and subtract, on every row. Absent rather than
                      guessed when the service sent no date to count from. */}
                  {waiting === null ? null : (
                    <span className="mt-1.5 inline-flex items-center rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                      waiting {waiting}
                    </span>
                  )}
                </td>
                <td className="px-3 py-3 text-[13px] text-ink">
                  {lesson.student_name ?? <span className="text-muted">&mdash;</span>}
                </td>
                <td className="px-3 py-3">
                  {lesson.parent_email === null ? (
                    <span className="text-[12px] text-muted">nobody mapped</span>
                  ) : (
                    <>
                      {/* THE ADDRESS IS NEVER WRITTEN TWICE. The name line used
                          to fall back to the address, so a mapping with no name
                          - which is every typed-in parent, and was all four
                          rows on 10 Dec 2026 - printed the same string above
                          itself. The address is the part that must always show:
                          the admin is approving where an email goes, and a name
                          alone does not tell them that. */}
                      {lesson.parent_name === null ? null : (
                        <span className="block text-[13px] text-ink">
                          {lesson.parent_name}
                        </span>
                      )}
                      <span
                        className={
                          lesson.parent_name === null
                            ? 'block text-[13px] text-ink'
                            : 'block text-[11px] text-muted'
                        }
                      >
                        {lesson.parent_email}
                      </span>
                    </>
                  )}
                </td>
                <td className="px-3 py-3">
                  {lesson.url === null ? (
                    <span className="text-[12px] text-muted">no link</span>
                  ) : (
                    <a
                      href={lesson.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[12px] font-semibold text-purple hover:underline"
                    >
                      Open the form
                    </a>
                  )}
                </td>
                {allowTestRecipient ? (
                  <td className="px-3 py-3">
                    {/* EMPTY MEANS THE PARENT. No checkbox to arm it and no
                        default value: an address is here because somebody typed
                        it, which is the only way this should ever be true. */}
                    <input
                      type="email"
                      value={addresses[lesson.id] ?? ''}
                      onChange={(event) =>
                        setAddresses((prev) => ({ ...prev, [lesson.id]: event.target.value }))
                      }
                      disabled={state.kind === 'sending' || done}
                      aria-invalid={atField}
                      // Tied to the message, so a screen reader reads the
                      // refusal with the field rather than leaving it stranded.
                      {...(atField ? { 'aria-describedby': errorId } : {})}
                      placeholder="leave blank for the parent"
                      aria-label={`Send ${lesson.student_name ?? 'this lesson'}'s form to this address instead of the parent`}
                      className={`w-56 rounded-[10px] border bg-surface px-3 py-1.5 text-[12px] text-ink placeholder:text-muted focus:outline-none disabled:opacity-50 ${
                        atField ? 'border-red-700 focus:border-red-700' : 'border-line focus:border-purple'
                      }`}
                    />
                    {atField && state.kind === 'blocked' ? (
                      <span
                        id={errorId}
                        role="alert"
                        className="mt-1 block text-[11px] text-red-800"
                      >
                        {state.detail}
                      </span>
                    ) : null}
                  </td>
                ) : null}
                <td className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void send(lesson)}
                    // A sent or refused row cannot be clicked again. Not a
                    // correctness guard - `signoff_approve` is idempotent and
                    // the send re-checks - but a second click on a row that has
                    // already gone is nothing but a question about what it did.
                    disabled={state.kind === 'sending' || done}
                    className="rounded-[10px] border border-line bg-surface px-4 py-1.5 text-[12px] font-semibold text-purple shadow-sm transition hover:border-purple disabled:opacity-50"
                  >
                    {/* THE BUTTON SAYS WHERE IT IS GOING. A Send that emails
                        somewhere other than the parent must not read the same
                        as one that does - this is the last thing the admin sees
                        before a child's lesson details leave the building. */}
                    {state.kind === 'sending'
                      ? 'Sending…'
                      : (addresses[lesson.id] ?? '').trim() === ''
                        ? 'Send'
                        : 'Send to that address'}
                  </button>
                  {note === null || atField ? null : (
                    <span
                      className={`mt-2 block text-[11px] ${note.tone}`}
                      role={state.kind === 'error' ? 'alert' : 'status'}
                    >
                      {note.text}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
