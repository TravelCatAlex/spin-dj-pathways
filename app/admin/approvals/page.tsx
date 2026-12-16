import Card from "../../components/molecules/Card";
import { currentIsAdmin } from "../../lib/require-admin";
import { pageWindow, parsePage } from "../../lib/signoff-mapping";
import { fetchAwaiting, serviceTarget } from "../../lib/signoff-service";
import { groupUnmapped } from "../../lib/unmapped-students";
import { oldestWaiting, waitingLabel } from "../../lib/waiting-age";
import ApprovalQueue from "../ApprovalQueue";
import Pager from "../Pager";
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

/**
 * ONE PAGE OF THE QUEUE AT A TIME (16 Dec 2026), the way /admin pages its
 * roster: the page number lives in the URL, the service sends that page and
 * the WHOLE queue's total and oldest date beside it, and only that page's
 * parents are looked up. Asked for all at once, the read grew with the backlog
 * until it outlasted this portal's patience - "the royalty service did not
 * answer" at 221 lessons.
 */
const PAGE_SIZE = 25;

/** The link to one page of the queue; page 1 is the bare address. */
function approvalsHref(page: number): string {
  return page > 1 ? `/admin/approvals?page=${String(page)}` : "/admin/approvals";
}

const MISSING: Readonly<Record<string, string>> = {
  "not-configured":
    "The royalty service is not configured for this portal yet (SIGNOFF_SERVICE_URL and SIGNOFF_SERVICE_TOKEN), or sign-off is not configured there.",
  unreachable: "The royalty service did not answer.",
  refused: "The royalty service refused this portal’s request.",
};

export default async function AdminApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await currentIsAdmin())) {
    return (
      <Card title="Approvals" icon="check" action={null}>
        <p className="text-[13px] text-ink-soft">
          This page is for studio administrators.
        </p>
      </Card>
    );
  }

  const page = parsePage((await searchParams)["page"]);
  const result = await fetchAwaiting(serviceTarget(), fetch, {
    page,
    pageSize: PAGE_SIZE,
  });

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
  // THE WHOLE QUEUE'S FIGURES, NOT THIS PAGE'S. From a service that pages, the
  // total and the oldest date are the queue's own; from an older one there is
  // no paging, the page holds what was sent, and it is counted as before.
  const paging = result.paging;
  const total = paging?.total ?? result.lessons.length;
  const queueAge = waitingLabel(
    oldestWaiting(
      paging === undefined
        ? result.lessons.map((lesson) => lesson.lesson_date_iso ?? null)
        : [paging.oldestDateIso],
      result.asOf,
    ),
  );
  const window = pageWindow(
    page,
    paging?.pageSize ?? PAGE_SIZE,
    total,
    result.lessons.length,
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
            {total}
            <span className="ml-1.5 text-[13px] font-semibold text-ink-soft">
              {total === 1 ? "lesson" : "lessons"}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {total === 0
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
        {total === 0 ? null : (
          <span className="inline-flex items-center whitespace-nowrap rounded-full bg-canvas px-2.5 py-1 text-[11px] font-bold text-ink-soft">
            {total === 1 ? "1 lesson" : `${total} lessons`}
          </span>
        )}
      </div>

      {result.lessons.length === 0 ? (
        <p className="mt-3 rounded-[12px] border border-line bg-canvas px-4 py-3 text-[13px] text-ink-soft">
          {/* A page past the end - lessons were sent while the admin paged, or
              a stale link - is not an empty queue, and saying so would be the
              same lie the error box above refuses to tell. */}
          {total > 0 ? (
            <>
              There is nothing on this page.{" "}
              <a href={approvalsHref(1)} className="font-semibold text-purple">
                Go back to the first one.
              </a>
            </>
          ) : (
            "No lesson is waiting for approval."
          )}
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

      {/* Only from a service that pages. An older one sent the first 200 and
          no total, and a pager over a list it cannot count would invent one.
          Not on a page past the end either: the shared window would read
          "Showing 0–225 of 221 (page 10 of 9)", and the message above already
          says what to do. */}
      {paging === undefined || result.lessons.length === 0 ? null : (
        <Pager
          page={page}
          hrefFor={approvalsHref}
          label="Approval queue pages"
          total={total}
          window={window}
          hideWhenSingle={total <= paging.pageSize}
        />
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
