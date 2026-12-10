import Card from "../../components/molecules/Card";
import { currentIsAdmin } from "../../lib/require-admin";
import { fetchAwaiting, serviceTarget } from "../../lib/signoff-service";
import { groupUnmapped } from "../../lib/unmapped-students";
import { oldestWaiting, waitingLabel } from "../../lib/waiting-age";
import ApprovalQueue from "../ApprovalQueue";
import UnmappedLessons from "../UnmappedLessons";

/**
 * PAGE — /admin/approvals
 *
 * The lessons waiting for somebody to look at them before a form is emailed to
 * a family (royalty-reporting task 044, ticket HRRAFEBAV-183).
 *
 * WHY THE QUEUE IS READ HERE AND NOT FETCHED BY THE BROWSER, the same answer
 * /admin gives: it is the page. Rendering a shell and then asking for its
 * contents would show an admin an empty queue first and the work second, and
 * this screen exists to answer one question on sight — what is waiting.
 *
 * AND IT CHECKS `currentIsAdmin()` ITSELF, which /admin does not have to. Every
 * read on that page goes through a SECURITY DEFINER function that asks the same
 * question in SQL, so a non-admin who reached it would be handed an empty list
 * BY THE DATABASE. This queue comes over HTTP from the royalty service, which
 * reads it as service_role — there is no RLS behind it. The layout's
 * `requireAdmin()` is navigation by its own admission, so this is the check that
 * actually stands between a signed-in student and a list of other children's
 * lessons and their parents' addresses.
 *
 * A FAILED READ IS SHOWN AS A FAILED READ. An empty queue means "nothing is
 * waiting", which is the most misleading thing this page could claim while a
 * backlog builds up behind an unreachable service.
 */
export const dynamic = "force-dynamic";

const MISSING: Readonly<Record<string, string>> = {
  "not-configured":
    "The royalty service is not configured for this portal yet (SIGNOFF_SERVICE_URL and SIGNOFF_SERVICE_TOKEN), or sign-off is not configured there.",
  unreachable: "The royalty service did not answer.",
  refused: "The royalty service refused this portal’s request.",
};

export default async function AdminApprovalsPage() {
  if (!(await currentIsAdmin())) {
    return (
      <Card title="Approvals" icon="check" action={null}>
        <p className="text-[13px] text-ink-soft">
          This page is for studio administrators.
        </p>
      </Card>
    );
  }

  const result = await fetchAwaiting(serviceTarget());

  if (!result.ok) {
    return (
      <Card title="Approvals" icon="check" action={null}>
        <p
          className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
          role="alert"
        >
          The queue could not be read, so nothing is shown — this is not the
          same as there being nothing waiting. {MISSING[result.reason]}
        </p>
      </Card>
    );
  }

  // THE TWO NUMBERS THE PAGE EXISTS TO ANSWER, worked out once and shown
  // before either table. A count buried in a sentence above one list and a
  // badge below another is not a state an admin can read at a glance, and this
  // screen's whole job is "what is waiting".
  //
  // Grouped here as well as inside the section below it: `groupUnmapped` is a
  // pure function of the same rows, so the two cannot disagree, and the
  // alternative - passing a grouped list down - would put the section's own
  // rule in its caller.
  const students = groupUnmapped(result.unmapped);
  const queueAge = waitingLabel(
    oldestWaiting(
      result.lessons.map((lesson) => lesson.lesson_date_iso ?? null),
      result.asOf,
    ),
  );
  const blockedAge = waitingLabel(
    oldestWaiting(
      students.map((student) => student.firstDateIso),
      result.asOf,
    ),
  );

  return (
    <Card title="Approvals" icon="check" action={null}>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-[12px] border border-line bg-canvas px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">
            Ready to send
          </p>
          <p className="mt-0.5 text-[22px] font-bold leading-tight text-ink">
            {result.lessons.length}
            <span className="ml-1.5 text-[13px] font-semibold text-ink-soft">
              {result.lessons.length === 1 ? "lesson" : "lessons"}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {result.lessons.length === 0
              ? "Nothing is waiting for approval."
              : queueAge === null
                ? "Each one is emailed only when you send it."
                : `Oldest waiting ${queueAge}.`}
          </p>
        </div>

        {/* AMBER, AND ONLY WHEN THERE IS SOMETHING IN IT. The same colour the
            roster gives "No parent recorded", because it is the same condition
            seen from the other end. An empty amber tile would be a permanent
            warning about nothing. */}
        {students.length === 0 ? null : (
          <div className="rounded-[12px] border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
              Waiting on a parent
            </p>
            <p className="mt-0.5 text-[22px] font-bold leading-tight text-amber-900">
              {students.length}
              <span className="ml-1.5 text-[13px] font-semibold text-amber-800">
                {students.length === 1 ? "student" : "students"}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-amber-800">
              {result.unmapped.length === 1
                ? "1 lesson"
                : `${result.unmapped.length} lessons`}
              {blockedAge === null ? "" : ` · oldest waiting ${blockedAge}`}
            </p>
          </div>
        )}
      </div>

      {/* THE FLAG, STATED. With approval switched off the sync emails parents
          the moment a lesson is marked attended, and an empty queue then means
          something entirely different from an empty queue with it on. An admin
          looking at this page must not have to guess which world they are in.
          The COUNT has moved to the tile above; this says what the count is
          about, which is the half a number cannot carry. */}
      <p className="mb-4 max-w-[70ch] text-[13px] leading-relaxed text-ink-soft">
        {result.requireApproval ? (
          <>Nothing is emailed to a parent until it is sent from here.</>
        ) : (
          <>
            <strong className="font-semibold text-ink">
              Approval is switched off.
            </strong>{" "}
            Sign-off forms are emailed automatically as lessons are marked
            attended. Anything listed below was held while approval was on and
            still needs sending.
          </>
        )}
      </p>

      {/* SAID OUT LOUD WHEN IT IS ON, because a row that emails somewhere other
          than the mapped parent looks identical to one that does not until you
          read the field. An admin who has forgotten this is switched on would
          otherwise have no reason to look. Quieter than it was - it is a
          standing condition, not the page's headline. */}
      {result.allowTestRecipient ? (
        <p
          className="mb-4 rounded-[12px] border border-line bg-canvas px-4 py-2.5 text-[12px] leading-relaxed text-ink-soft"
          role="status"
        >
          <strong className="font-semibold text-ink">
            Testing: you can send to another address.
          </strong>{" "}
          Fill in &ldquo;Send to instead&rdquo; on a row and that lesson is
          emailed there rather than to the parent. It is the real send &mdash;
          the lesson is marked sent and the parent will not receive it
          afterwards.
        </p>
      ) : null}

      {/* A HEADING ON THIS HALF TOO. Without one the queue reads as the page
          and the section under it as an afterthought, when they are two lists
          of the same standing: one you can act on, one you cannot. */}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Ready to send</h2>
        {result.lessons.length === 0 ? null : (
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-canvas px-2.5 py-1 text-[11px] font-bold text-ink-soft">
            {result.lessons.length === 1
              ? "1 lesson"
              : `${result.lessons.length} lessons`}
          </span>
        )}
      </div>

      {result.lessons.length === 0 ? (
        <p className="mt-3 rounded-[12px] border border-line bg-canvas px-4 py-3 text-[13px] text-ink-soft">
          No lesson is waiting for approval.
        </p>
      ) : (
        <div className="mt-3">
          <ApprovalQueue
            lessons={result.lessons}
            allowTestRecipient={result.allowTestRecipient}
            asOf={result.asOf}
          />
        </div>
      )}

      {/* SHOWN WHATEVER THE QUEUE ABOVE SAYS, because an empty queue with
          lessons stuck behind a missing mapping is the exact case this section
          exists for: "No lesson is waiting for approval" on its own reads as
          "nothing to do" while attended lessons pile up unsent. Hidden only
          when there are none - and from an older service, which sends no such
          field at all. */}
      {result.unmapped.length === 0 ? null : (
        <UnmappedLessons lessons={result.unmapped} asOf={result.asOf} />
      )}
    </Card>
  );
}
