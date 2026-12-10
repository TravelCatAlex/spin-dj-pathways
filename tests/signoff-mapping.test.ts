import { describe, expect, it } from "vitest";

import {
  dependsOnStudent,
  fiSummary,
  hasWaiting,
  heldCount,
  pageWindow,
  readyTypedParent,
  typedAddressProblem,
  typedParentReceipt,
  parsePage,
  parseSearch,
  parseView,
  relationshipLabel,
  rosterHref,
  optionStartingWith,
  relationshipMore,
  removalLeavesNoRecipient,
  saveWarning,
  totalForView,
  withPinnedRow,
  wlProfileUrl,
  type RelationshipOption,
  type RelationshipRow,
  type RosterCounts,
  type RosterRow,
} from "../app/lib/signoff-mapping";
import {
  ADMIN_PREFIX,
  homeFor,
  isAdminPath,
  landingFor,
  prefixOwner,
  requiresSession,
} from "../app/lib/role";

/**
 * The decisions behind the parent-mapping page.
 *
 * These are the parts that can be wrong QUIETLY. A broken layout is obvious the
 * first time anybody opens the page; a mapping saved without its warning looks
 * exactly like one that works, and is discovered a month later when a parent
 * says they never received anything.
 */

/** As `signoff_relationship_types()` returns them: Parent and Guardian sign. */
const OPTIONS: RelationshipOption[] = [
  { value: "parent", can_sign: true },
  { value: "guardian", can_sign: true },
  { value: "spouse", can_sign: false },
  { value: "sibling", can_sign: false },
  { value: "child", can_sign: false },
  { value: "dependent", can_sign: false },
  { value: "friend", can_sign: false },
  { value: "caregiver", can_sign: false },
  { value: "care_receiver", can_sign: false },
  { value: "other", can_sign: false },
];

describe("the admin prefix is a capability, not a role", () => {
  // The bug this prevents is a redirect loop: the studio admin is staff, so they
  // already hold the teacher role. If `/admin` were a role prefix, `requireRole`
  // would send them to `/teacher` every time they opened the page meant for them.
  it("is not owned by any role", () => {
    expect(prefixOwner(ADMIN_PREFIX)).toBeNull();
    expect(prefixOwner("/admin/anything")).toBeNull();
  });

  it("still requires a session, like the role prefixes do", () => {
    expect(requiresSession("/admin")).toBe(true);
    expect(requiresSession("/admin/anything")).toBe(true);
    expect(requiresSession("/teacher")).toBe(true);
    expect(requiresSession("/student")).toBe(true);
  });

  it("leaves the public pages alone", () => {
    expect(requiresSession("/login")).toBe(false);
    expect(requiresSession("/unlinked")).toBe(false);
    expect(requiresSession("/")).toBe(false);
  });

  // "/administrators" is not "/admin". A prefix test that uses bare
  // `startsWith` lets an unrelated path inherit a guard, which is the kind of
  // thing that is right until somebody adds a route.
  it("does not match a path that merely starts with the same letters", () => {
    expect(isAdminPath("/administrators")).toBe(false);
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/")).toBe(true);
  });
});

describe("the three types that point the wrong way", () => {
  it.each(["child", "dependent", "care_receiver"])(
    "%s describes a dependant of the student",
    (t) => {
      expect(dependsOnStudent(t)).toBe(true);
    },
  );

  it.each([
    "parent",
    "guardian",
    "spouse",
    "sibling",
    "friend",
    "caregiver",
    "other",
  ])("%s does not", (t) => {
    expect(dependsOnStudent(t)).toBe(false);
  });

  // The pair this exists for. One letter of difference in the dropdown, and the
  // opposite meaning.
  it("tells caregiver from care_receiver", () => {
    expect(dependsOnStudent("caregiver")).toBe(false);
    expect(dependsOnStudent("care_receiver")).toBe(true);
  });
});

describe("what the admin is told when they save", () => {
  it("says nothing for a parent or a guardian", () => {
    expect(saveWarning("parent", OPTIONS).level).toBe("none");
    expect(saveWarning("guardian", OPTIONS).level).toBe("none");
  });

  // A sibling is a real relationship the studio may want on file. It is saved,
  // and it is said out loud that nothing will be sent for it.
  it("warns that a type which cannot sign will hold the lessons", () => {
    const w = saveWarning("sibling", OPTIONS);
    expect(w.level).toBe("held");
    expect(w.text).toContain("held");
    expect(w.text).toContain("parent or guardian");
  });

  // Stronger words, and its own level, because this is not an ineligible
  // relationship - it is almost certainly the wrong person.
  it.each(["child", "dependent", "care_receiver"])(
    "warns differently for %s, which is a likely mistake",
    (t) => {
      const w = saveWarning(t, OPTIONS);
      expect(w.level).toBe("wrong-direction");
      expect(w.text).toContain("depends on this student");
    },
  );

  it("refuses a type WellnessLiving does not record, before the database has to", () => {
    expect(saveWarning("best-friend-forever", OPTIONS).level).toBe("held");
  });

  // The page must never decide eligibility for itself. If the database said
  // Caregiver may sign, the page would have to agree - that is the whole reason
  // the rule lives in SQL.
  it("follows the database rather than a list of its own", () => {
    const withCaregiver = OPTIONS.map((o) =>
      o.value === "caregiver" ? { ...o, can_sign: true } : o,
    );
    expect(saveWarning("caregiver", withCaregiver).level).toBe("none");
  });

  // ...with one exception, and it is deliberate. A dependant is refused even if
  // the database contradicts itself, because that mistake has a victim.
  it("still refuses a dependant even if the database says they may sign", () => {
    const wrong = OPTIONS.map((o) =>
      o.value === "child" ? { ...o, can_sign: true } : o,
    );
    expect(saveWarning("child", wrong).level).toBe("wrong-direction");
  });
});

describe("how a row reads", () => {
  it("spells the types the way WellnessLiving spells them", () => {
    expect(relationshipLabel("care_receiver")).toBe("Care receiver");
    expect(relationshipLabel("parent")).toBe("Parent");
  });

  it("says when a student has no FI group, rather than showing nothing", () => {
    expect(fiSummary([])).toBe("No FI group");
  });

  // Two FI groups holds the lesson in the royalty service. Showing the first one
  // would make a held student look fine.
  it("says when there are two FI groups", () => {
    expect(fiSummary(["ISS", "Self Pay"])).toContain("two FI groups");
    expect(fiSummary(["ISS"])).toBe("ISS");
  });

  it("builds a WellnessLiving profile link with the uid escaped", () => {
    expect(wlProfileUrl("36453855")).toBe(
      "https://app.wellnessliving.com/rs/profile.html?uid=36453855",
    );
    expect(wlProfileUrl("a b&c")).toContain("uid=a%20b%26c");
  });
});

// ---------------------------------------------------------------------------
// Migration 0077 — an administrator who has no WellnessLiving profile
// ---------------------------------------------------------------------------

describe("where somebody lands after signing in", () => {
  // The bug this exists to prevent: such an admin has NO role, so `homeFor`
  // answers '/login' and `requireRole` answers '/unlinked'. Either way the
  // person who administers the studio signs in and is told they are not linked
  // to anybody.
  it("sends a role-less administrator to /admin, not to /login", () => {
    expect(landingFor("none", true)).toBe("/admin");
    expect(homeFor("none")).toBe("/login");
  });

  // They work in their own section all day; mapping parents is an errand they
  // reach from the link, not a place to be dropped every morning.
  it("sends an admin who also teaches to their own section", () => {
    expect(landingFor("teacher", true)).toBe("/teacher");
    expect(landingFor("student", true)).toBe("/student");
  });

  it("leaves everybody else exactly where they were", () => {
    expect(landingFor("teacher", false)).toBe(homeFor("teacher"));
    expect(landingFor("student", false)).toBe(homeFor("student"));
    expect(landingFor("none", false)).toBe(homeFor("none"));
  });

  // `'none'` must keep meaning what it meant: an identity with no role AND no
  // capability is a real state, not an error, and still belongs on /unlinked.
  it("does not turn every role-less identity into an admin", () => {
    expect(landingFor("none", false)).not.toBe("/admin");
  });
});

// ---------------------------------------------------------------------------
// Paging (migration 0078 pages the roster; these are the sums around it)
// ---------------------------------------------------------------------------

describe("the page number out of the URL", () => {
  it("reads a normal page", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(undefined)).toBe(1);
  });

  // A query string is a string from a stranger. Every one of these would
  // otherwise reach the database as part of an OFFSET.
  it.each([["0"], ["-5"], ["abc"], [""], ["1e9999"], ["NaN"]])(
    "falls back to page one for %o",
    (raw) => {
      expect(parsePage(raw)).toBe(1);
    },
  );

  it("takes the first value when a parameter is repeated", () => {
    expect(parsePage(["2", "9"])).toBe(2);
  });
});

describe("what the pager says", () => {
  it("counts the first page from one", () => {
    const w = pageWindow(1, 25, 216, 25);
    expect(w.firstOnPage).toBe(1);
    expect(w.lastOnPage).toBe(25);
    expect(w.lastPage).toBe(9);
    expect(w.hasPrevious).toBe(false);
    expect(w.hasNext).toBe(true);
  });

  it("counts a middle page from where it starts", () => {
    const w = pageWindow(2, 25, 216, 25);
    expect(w.firstOnPage).toBe(26);
    expect(w.lastOnPage).toBe(50);
    expect(w.hasPrevious).toBe(true);
    expect(w.hasNext).toBe(true);
  });

  // The last page is short. Arithmetic alone would claim "201-225 of 216",
  // which is why rowsOnPage is counted rather than assumed.
  it("does not overcount a short last page", () => {
    const w = pageWindow(9, 25, 216, 16);
    expect(w.firstOnPage).toBe(201);
    expect(w.lastOnPage).toBe(216);
    expect(w.hasNext).toBe(false);
  });

  // "Showing 1-0 of 0" is what a bare (page - 1) * size + 1 produces, and it
  // reads like a bug to anybody looking at it.
  it("reports nothing as 0 of 0, not 1 of 0", () => {
    const w = pageWindow(1, 25, 0, 0);
    expect(w.firstOnPage).toBe(0);
    expect(w.lastOnPage).toBe(0);
    expect(w.lastPage).toBe(1);
    expect(w.hasNext).toBe(false);
  });

  it("offers no next step past the end", () => {
    expect(pageWindow(99, 25, 216, 0).hasNext).toBe(false);
  });

  it("treats an exact multiple as a whole last page", () => {
    expect(pageWindow(2, 25, 50, 25).hasNext).toBe(false);
    expect(pageWindow(1, 25, 50, 25).hasNext).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Views (migration 0080): a linked student has to be findable again
// ---------------------------------------------------------------------------

describe("which view the URL asks for", () => {
  it("reads the three it knows", () => {
    expect(parseView("all")).toBe("all");
    expect(parseView("attention")).toBe("attention");
    expect(parseView("linked")).toBe("linked");
  });

  it("is forgiving about case and spacing", () => {
    expect(parseView(" LINKED ")).toBe("linked");
  });

  // The database does the same with an unknown filter, and the two must agree:
  // if this said `attention` where SQL understood `all`, the tab would
  // highlight one thing and the table show another, and nothing would look
  // broken enough to investigate.
  it.each([["nonsense"], [""], [undefined], ["ready"], ["held"]])(
    "falls back to all for %o",
    (raw) => {
      expect(parseView(raw)).toBe("all");
    },
  );

  it("takes the first value when the parameter is repeated", () => {
    expect(parseView(["linked", "attention"])).toBe("linked");
  });
});

describe("links back into the roster", () => {
  // The common link is the bare one. Spelling out the defaults would make
  // /admin and /admin?view=all&page=1 two URLs for one screen.
  it("says only what differs from the default", () => {
    expect(rosterHref("all", 1)).toBe("/admin");
  });

  it("carries the view on its own", () => {
    expect(rosterHref("linked", 1)).toBe("/admin?view=linked");
  });

  it("carries the page on its own", () => {
    expect(rosterHref("all", 3)).toBe("/admin?page=3");
  });

  // The one that matters: a pager that dropped the view would quietly move the
  // admin from "Needs attention" back to "All" on page two, which reads as rows
  // appearing out of nowhere.
  it("carries both together", () => {
    expect(rosterHref("attention", 4)).toBe("/admin?view=attention&page=4");
  });
});

// ---------------------------------------------------------------------------
// Searching the roster (migration 0081)
// ---------------------------------------------------------------------------

describe("the student search out of the URL", () => {
  it("reads and trims a query", () => {
    expect(parseSearch("  Deegan ")).toBe("Deegan");
    expect(parseSearch("36453866")).toBe("36453866");
  });

  it("treats every shape of absent as no search", () => {
    expect(parseSearch(undefined)).toBe("");
    expect(parseSearch("")).toBe("");
    expect(parseSearch("   ")).toBe("");
  });

  it("takes the first value when the parameter is repeated", () => {
    expect(parseSearch(["Cato", "Chan"])).toBe("Cato");
  });
});

describe("links carry the search as well as the view and page", () => {
  it("leaves an empty search out of the URL", () => {
    expect(rosterHref("all", 1, "")).toBe("/admin");
    expect(rosterHref("all", 1, "   ")).toBe("/admin");
  });

  it("carries a search on its own", () => {
    expect(rosterHref("all", 1, "Deegan")).toBe("/admin?q=Deegan");
  });

  // The one that matters: a pager that dropped the search would silently widen
  // the list back to every student on page two, which reads as rows appearing
  // from nowhere.
  it("carries all three together", () => {
    expect(rosterHref("attention", 3, "Chan")).toBe(
      "/admin?view=attention&page=3&q=Chan",
    );
  });

  it("encodes a search that would otherwise break the query string", () => {
    expect(rosterHref("all", 1, "a&b=c")).toBe("/admin?q=a%26b%3Dc");
  });
});

// ---------------------------------------------------------------------------
// Which count pages the view (migration 0082)
//
// THE BUG THIS REPLACES. The counts used to be columns on every roster row, so
// the page read them off `roster[0]`. A view matching no students returns no
// rows, and every total then fell back to zero: an admin who removed their only
// parent link was told the studio had 0 students and 0 needing attention, when
// it had 216 of each. The counts now come from their own query, which always
// returns one row.
// ---------------------------------------------------------------------------

const counts = (
  all: number,
  attention: number,
  linked: number,
): RosterCounts => ({
  all_count: all,
  attention_count: attention,
  linked_count: linked,
});

describe("the count that pages the current view", () => {
  it("takes the whole search for All, and each part for its own tab", () => {
    const c = counts(216, 215, 1);
    expect(totalForView("all", c)).toBe(216);
    expect(totalForView("attention", c)).toBe(215);
    expect(totalForView("linked", c)).toBe(1);
  });

  // The exact report: the only link is removed while standing on "Linked".
  // "Linked" is genuinely empty, and that must not make the other two empty.
  it("reports an empty view as empty WITHOUT emptying the roster", () => {
    const afterRemovingTheOnlyLink = counts(216, 216, 0);
    expect(totalForView("linked", afterRemovingTheOnlyLink)).toBe(0);
    expect(totalForView("attention", afterRemovingTheOnlyLink)).toBe(216);
    expect(totalForView("all", afterRemovingTheOnlyLink)).toBe(216);
  });

  it("reports a search that matched nobody as zero in every view", () => {
    const noMatches = counts(0, 0, 0);
    expect(totalForView("all", noMatches)).toBe(0);
    expect(totalForView("attention", noMatches)).toBe(0);
    expect(totalForView("linked", noMatches)).toBe(0);
  });

  // bigint over PostgREST can arrive as a string. Unconverted, '216' + 0 would
  // concatenate and the pager would compute a nonsense number of pages.
  it("converts counts that arrive as strings", () => {
    const asStrings = {
      all_count: "216",
      attention_count: "215",
      linked_count: "1",
    } as unknown as RosterCounts;
    expect(totalForView("all", asStrings)).toBe(216);
    expect(totalForView("attention", asStrings)).toBe(215);
  });

  // A failed or absent counts read is zero, not a crash - but it is also the one
  // case the page refuses to render, so this only guards the arithmetic.
  it("treats a missing counts row as zero rather than throwing", () => {
    expect(totalForView("all", undefined)).toBe(0);
    expect(totalForView("attention", undefined)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Keeping a just-saved row in place
//
// Linking a parent from "Needs attention" makes the student ready, so the next
// render of that view correctly does not contain them - the row vanished from
// under the admin mid-confirmation, taking the open panel and the scroll
// position with it. Reported 2 Dec 2026, in a backfill of 216 students.
// ---------------------------------------------------------------------------

const student = (
  uid: string,
  state: RosterRow["state"] = "unmapped",
): RosterRow => ({
  uid,
  student_name: `Student ${uid}`,
  fi_titles: [],
  parent_uid: null,
  parent_name: null,
  parent_email: null,
  relationship_type: null,
  can_sign: null,
  mapped_at: null,
  relationship_count: 0,
  state,
});

const uids = (rows: readonly RosterRow[]): string[] => rows.map((r) => r.uid);

describe("a just-saved row holds its place", () => {
  const roster = [student("a"), student("b"), student("c"), student("d")];

  it("leaves the roster untouched when nothing is pinned", () => {
    expect(withPinnedRow(roster, null)).toBe(roster);
  });

  // The reported case: 'b' was saved and the refreshed view no longer has it.
  it("puts a row the view no longer returns back where it was", () => {
    const saved = { ...student("b", "ready"), parent_name: "Ryan Deegan" };
    const after = withPinnedRow([student("a"), student("c"), student("d")], {
      row: saved,
      index: 1,
    });
    expect(uids(after)).toEqual(["a", "b", "c", "d"]);
    expect(after[1]?.state).toBe("ready");
    expect(after[1]?.parent_name).toBe("Ryan Deegan");
  });

  it("shows the saved result for a row that is still in the view", () => {
    const saved = {
      ...student("c", "unreachable"),
      parent_name: "No Email Person",
    };
    const after = withPinnedRow(roster, { row: saved, index: 2 });
    expect(uids(after)).toEqual(["a", "b", "c", "d"]);
    expect(after[2]?.state).toBe("unreachable");
    expect(after).toHaveLength(4);
  });

  // The pinned row must never appear twice: once substituted, once appended.
  it("never duplicates the pinned row", () => {
    const after = withPinnedRow(roster, {
      row: student("b", "ready"),
      index: 1,
    });
    expect(after.filter((r) => r.uid === "b")).toHaveLength(1);
  });

  // The list it goes back into is one row shorter than the one it left, so the
  // last row on a page saves to an index past the end. `splice` appends there,
  // which is the right place for it.
  it("appends a row whose position is past the end of the shortened list", () => {
    const after = withPinnedRow([student("a")], {
      row: student("z", "ready"),
      index: 9,
    });
    expect(uids(after)).toEqual(["a", "z"]);
  });

  // Without the lower guard, `splice` reads a negative index as an offset from
  // the END and drops the row in an arbitrary place rather than at the top.
  it("puts a row with a negative position at the top, not near the end", () => {
    const after = withPinnedRow([student("a"), student("b"), student("c")], {
      row: student("z", "ready"),
      index: -2,
    });
    expect(uids(after)).toEqual(["z", "a", "b", "c"]);
  });

  it("handles the view emptying completely", () => {
    const after = withPinnedRow([], {
      row: student("only", "ready"),
      index: 0,
    });
    expect(uids(after)).toEqual(["only"]);
  });

  it("does not mutate the roster it was given", () => {
    const original = [student("a"), student("c")];
    withPinnedRow(original, { row: student("b", "ready"), index: 1 });
    expect(uids(original)).toEqual(["a", "c"]);
  });
});

// ---------------------------------------------------------------------------
// Type-to-select in the relationship listbox
//
// The relationship picker is no longer a native <select> — a browser draws the
// open list itself and no CSS reaches it. Type-to-select is one of the things
// the native element gave for free and this now owns.
// ---------------------------------------------------------------------------

describe("finding an option by what was typed", () => {
  const opts = [
    { value: "parent" },
    { value: "guardian" },
    { value: "spouse" },
    { value: "sibling" },
    { value: "caregiver" },
    { value: "care_receiver" },
  ];

  it("finds the first option starting with the letters", () => {
    expect(optionStartingWith(opts, "g")).toBe(1);
    expect(optionStartingWith(opts, "gu")).toBe(1);
    expect(optionStartingWith(opts, "par")).toBe(0);
  });

  it("ignores case, since nobody types a capital to search a list", () => {
    expect(optionStartingWith(opts, "G")).toBe(1);
    expect(optionStartingWith(opts, "SIB")).toBe(3);
  });

  // "s" alone reaches Spouse; a second "i" must move to Sibling rather than
  // keep the first match that still begins with "s".
  it("narrows as more letters arrive", () => {
    expect(optionStartingWith(opts, "s")).toBe(2);
    expect(optionStartingWith(opts, "si")).toBe(3);
  });

  // Matched on the LABEL, not the stored value: `care_receiver` is shown as
  // "Care receiver", so "care r" must find it and "care_" must not.
  it("matches the label the admin is reading, not the stored value", () => {
    expect(optionStartingWith(opts, "care r")).toBe(5);
    expect(optionStartingWith(opts, "care_")).toBe(-1);
  });

  it("reports no match rather than guessing", () => {
    expect(optionStartingWith(opts, "zz")).toBe(-1);
  });

  // Matched at the START, not anywhere in the label. "Parent" contains "are"
  // and "Guardian" contains "ard" — a substring match would jump the selection
  // to a word the admin has not begun typing.
  it("matches the beginning of a label, not the middle of one", () => {
    expect(optionStartingWith(opts, "are")).toBe(-1);
    expect(optionStartingWith(opts, "ard")).toBe(-1);
    expect(optionStartingWith(opts, "ouse")).toBe(-1);
  });

  // A stray modifier or a reset must not silently move the selection to the
  // first option.
  it("matches nothing on an empty string", () => {
    expect(optionStartingWith(opts, "")).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// Several relationships per student (0083)
//
// A student may now hold several relationships with exactly one receiving the
// form. The roster row shows THE RECIPIENT plus a count of the others, and
// removing the recipient leaves the student held rather than promoting whoever
// happens to remain.
// ---------------------------------------------------------------------------

function relation(
  id: string,
  over: Partial<RelationshipRow> = {},
): RelationshipRow {
  return {
    id,
    uid: "s1",
    parent_uid: `p-${id}`,
    parent_name: `Parent ${id}`,
    parent_email: `${id}@example.com`,
    relationship_type: "parent",
    can_sign: true,
    is_recipient: false,
    mapped_at: "2026-12-03T00:00:00Z",
    ...over,
  };
}

describe("the count of other relationships", () => {
  // It counts the OTHERS: the row already names one of them.
  it("says nothing when the student has one relationship", () => {
    expect(relationshipMore(1)).toBe("");
  });

  it("counts everyone the row is not already showing", () => {
    expect(relationshipMore(2)).toBe("+1");
    expect(relationshipMore(3)).toBe("+2");
    expect(relationshipMore(10)).toBe("+9");
  });

  // An unmapped student has no row to append to, and a negative is not a count.
  it("says nothing for zero", () => {
    expect(relationshipMore(0)).toBe("");
    expect(relationshipMore(-1)).toBe("");
  });
});

describe("removing a relationship", () => {
  it("warns when the one leaving is the only recipient", () => {
    const rows = [relation("a", { is_recipient: true }), relation("b")];
    expect(removalLeavesNoRecipient(rows, "a")).toBe(true);
  });

  // Removing a non-recipient does not change where the form goes, so the panel
  // does not stop to ask.
  it("does not warn when the one leaving does not receive", () => {
    const rows = [relation("a", { is_recipient: true }), relation("b")];
    expect(removalLeavesNoRecipient(rows, "b")).toBe(false);
  });

  it("does not warn about a relationship that is not there", () => {
    expect(removalLeavesNoRecipient([relation("a")], "zzz")).toBe(false);
  });

  // The last relationship going is still the recipient going.
  it("warns when the recipient is also the last relationship", () => {
    expect(
      removalLeavesNoRecipient([relation("a", { is_recipient: true })], "a"),
    ).toBe(true);
  });

  // THE CASE THAT CAUGHT A MUTATION. The recipient was removed earlier and two
  // siblings remain, so the student is already held. Removing one of them
  // changes nothing about where the form goes - there is nothing left to warn
  // about, and warning here would train the admin to click through the dialog
  // that matters.
  it("does not warn when the student already has no recipient", () => {
    const rows = [
      relation("a", { relationship_type: "sibling", can_sign: false }),
      relation("b", { relationship_type: "sibling", can_sign: false }),
    ];
    expect(removalLeavesNoRecipient(rows, "a")).toBe(false);
    expect(removalLeavesNoRecipient(rows, "b")).toBe(false);
  });
});

describe("a parent WellnessLiving does not have (task 046)", () => {
  // ORDINARY ADDRESSES PASS, and so do the awkward-but-valid ones. Every
  // rejection here costs a real parent their sign-off form: the admin has no
  // way round a refusal, and the student's lessons stay held.
  it.each([
    "parent@example.com",
    "tara.deegan@example.co.uk",
    "tara+studio@example.com",
    "o'brien@example.com",
    "TARA@EXAMPLE.COM",
    "a@b.co",
    "first.last@sub.domain.example.museum",
  ])("accepts %s", (address) => {
    expect(typedAddressProblem(address)).toBeNull();
  });

  // Only the shapes that cannot be an address at all.
  it.each([
    ["", "Type"],
    ["   ", "Type"],
    ["tara example.com", "space"],
    ["tara.example.com", "@"],
    ["tara@@example.com", "more than one @"],
    ["tara@ex@ample.com", "more than one @"],
    ["@example.com", "nothing before"],
    ["tara@", "nothing after"],
    ["tara@example", "dot"],
    ["tara@.example.com", "start or end with a dot"],
    ["tara@example.com.", "start or end with a dot"],
  ])("refuses %s", (address, because) => {
    const problem = typedAddressProblem(address);
    expect(problem).not.toBeNull();
    expect(problem).toContain(because);
  });

  // A TYPO INSIDE A WELL-FORMED ADDRESS IS ACCEPTED, and that is the deliberate
  // trade rather than an oversight. No syntax check can tell gmial.com from
  // gmail.com, and 0075 put the address in the studio's hands for that reason.
  // Pinned as a test so a future "tighter validation" is a decision, not a
  // tidy-up.
  it("cannot catch a typo in a valid address, and does not pretend to", () => {
    expect(typedAddressProblem("tara@gmial.com")).toBeNull();
  });

  it("trims what it stores, so the field and the database agree", () => {
    const ready = readyTypedParent({
      email: "  tara@example.com ",
      firstName: " Tara ",
      lastName: " Deegan ",
    });
    expect(ready).toEqual({
      ok: true,
      typed: {
        email: "tara@example.com",
        firstName: "Tara",
        lastName: "Deegan",
      },
    });
  });

  // THE ADDRESS IS REQUIRED, THE NAME IS NOT. Refusing the mapping over a
  // display name would hold a child's lessons for a greeting - 0088 already
  // made the sender cope with a nameless parent.
  it("saves with no name at all", () => {
    const ready = readyTypedParent({
      email: "tara@example.com",
      firstName: "",
      lastName: "",
    });
    expect(ready.ok).toBe(true);
  });

  it("refuses a mapping with no address, whatever the name says", () => {
    const ready = readyTypedParent({
      email: "  ",
      firstName: "Tara",
      lastName: "Deegan",
    });
    expect(ready.ok).toBe(false);
    if (!ready.ok) expect(ready.problem).toContain("Type");
  });

  // The receipt names the person if they were named, and the address if they
  // were not. "(no name) saved as Parent" reads as though the save lost
  // something the admin had just typed.
  it("confirms the save by name when there is one", () => {
    expect(
      typedParentReceipt({
        email: "tara@example.com",
        firstName: "Tara",
        lastName: "Deegan",
      }),
    ).toBe("Tara Deegan");
  });

  it("confirms the save by address when there is no name", () => {
    expect(
      typedParentReceipt({
        email: "tara@example.com",
        firstName: "",
        lastName: "",
      }),
    ).toBe("tara@example.com");
  });

  // Half a name is a name. A studio that knows only "Mrs Deegan" should see
  // "Deegan", not the address, and never "Deegan" with a leading space.
  it.each([
    [{ firstName: "Tara", lastName: "" }, "Tara"],
    [{ firstName: "", lastName: "Deegan" }, "Deegan"],
  ])("confirms the save with half a name (%o)", (name, expected) => {
    expect(typedParentReceipt({ email: "tara@example.com", ...name })).toBe(
      expected,
    );
  });
});

/**
 * The students who are actually holding an email up (migration 0090).
 *
 * "Needs attention" counts every student with no parent recorded - 131 of 218
 * on 10 Dec 2026 - but only 7 of them had attended lessons that cannot be sent
 * until somebody acts. The rest are children nobody has taught yet. These are
 * the rules that keep those two numbers apart, and the one that keeps an
 * un-migrated database from claiming the answer is zero.
 */
describe("how many lessons a student is holding up", () => {
  it("reads a count", () => {
    expect(heldCount(3)).toBe(3);
  });

  // bigint over PostgREST arrives as a STRING. Untouched, '12' > 0 is true
  // while '12' + 1 is '121' - the badge would read right and any arithmetic
  // on it would not.
  it("converts a count that arrives as a string", () => {
    expect(heldCount("12")).toBe(12);
  });

  it("reads nothing at all as nothing", () => {
    expect(heldCount(undefined)).toBe(0);
    expect(heldCount(null)).toBe(0);
    expect(heldCount(0)).toBe(0);
  });

  // A badge drawn from rubbish would be worse than no badge: it would send an
  // admin to a student who is not waiting on anything.
  it("refuses a value that is not a number", () => {
    expect(heldCount("many")).toBe(0);
    expect(heldCount(-4)).toBe(0);
  });
});

describe("whether the database knows about held lessons at all", () => {
  const base = { all_count: 218, attention_count: 131, linked_count: 87 };

  // THE DISTINCTION THE WHOLE FEATURE RESTS ON. A studio with nothing waiting
  // and a portal deployed ahead of its migration both count zero - and one of
  // them has a real answer. Only the presence of the field tells them apart,
  // so the tile and the tab ask this and not `> 0`.
  it("knows a real zero from a database that has never been asked", () => {
    expect(hasWaiting({ ...base, waiting_count: 0 })).toBe(true);
    expect(hasWaiting(base as RosterCounts)).toBe(false);
    expect(hasWaiting({ ...base, waiting_count: null })).toBe(false);
  });

  it("is false when there are no counts at all", () => {
    expect(hasWaiting(undefined)).toBe(false);
  });

  it("is true for a studio that does have students waiting", () => {
    expect(hasWaiting({ ...base, waiting_count: 7 })).toBe(true);
  });
});

describe("the waiting view", () => {
  it("is a view the URL may ask for", () => {
    expect(parseView("waiting")).toBe("waiting");
    expect(parseView(" WAITING ")).toBe("waiting");
  });

  it("pages on its own count, not on the attention count it narrows", () => {
    const c = {
      all_count: 218,
      attention_count: 131,
      linked_count: 87,
      waiting_count: 7,
      waiting_lesson_count: 12,
    };
    expect(totalForView("waiting", c)).toBe(7);
    expect(totalForView("attention", c)).toBe(131);
  });

  // An un-migrated database pages it as empty rather than as the whole roster.
  // The tab that reaches it is not drawn there at all.
  it("pages as empty when the database does not carry the count", () => {
    expect(
      totalForView("waiting", {
        all_count: 218,
        attention_count: 131,
        linked_count: 87,
      }),
    ).toBe(0);
  });

  it("carries into a link like any other view", () => {
    expect(rosterHref("waiting", 2, "sonny")).toBe(
      "/admin?view=waiting&page=2&q=sonny",
    );
  });
});
