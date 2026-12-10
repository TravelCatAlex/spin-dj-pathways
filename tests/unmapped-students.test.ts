import { describe, expect, it } from "vitest";

import type { UnmappedLesson } from "../app/lib/signoff-service";
import {
  dateRange,
  groupUnmapped,
  shortDate,
  summarise,
} from "../app/lib/unmapped-students";

/**
 * The grouping behind "Waiting on a parent mapping" (royalty-reporting task 047).
 *
 * The component that draws these is untested by design - the portal has no
 * component-testing setup - so every rule that could go wrong silently is
 * asserted here: the key, the order, the range, and the two cases where a null
 * must not become a label.
 */

function lesson(over: Partial<UnmappedLesson> = {}): UnmappedLesson {
  return {
    id: "l1",
    k_visit: "v1",
    uid: "stu-1",
    lesson_date: "Tuesday, December 9, 2026",
    lesson_date_iso: "2026-12-09",
    lesson_time: "8:30 PM",
    student_name: "Will Cato",
    teacher_name: "Kenyon Smith",
    course_code: "DJ FOR EVERYONE - 60 MINUTES",
    fi_title: "ISS",
    ...over,
  };
}

describe("shortDate", () => {
  it("reads a local date without moving the day", () => {
    // The trap: `new Date('2026-12-09')` is UTC midnight, which prints as the
    // 8th in New York. A date that is already local must not go through a Date.
    expect(shortDate("2026-12-09")).toBe("9 Dec");
  });

  it("drops the leading zero on a day", () => {
    expect(shortDate("2026-12-01")).toBe("1 Dec");
  });

  it('is null for a missing date, not "Invalid Date"', () => {
    expect(shortDate(null)).toBeNull();
  });

  it("is null for something that is not a date", () => {
    expect(shortDate("not a date")).toBeNull();
    // A month out of range is not a date either: no "9 undefined" on the page.
    expect(shortDate("2026-13-09")).toBeNull();
  });
});

describe("dateRange", () => {
  it("says one date once", () => {
    expect(dateRange("2026-12-09", "2026-12-09")).toBe("9 Dec");
  });

  it("says the month once inside one month", () => {
    expect(dateRange("2026-12-01", "2026-12-09")).toBe("1-9 Dec");
  });

  it("says both months across a boundary", () => {
    expect(dateRange("2026-11-28", "2026-12-09")).toBe("28 Nov - 9 Dec");
  });

  it("falls back to whichever end is readable", () => {
    expect(dateRange(null, "2026-12-09")).toBe("9 Dec");
    expect(dateRange("2026-12-01", null)).toBe("1 Dec");
  });

  it("is null when neither end is", () => {
    expect(dateRange(null, null)).toBeNull();
  });
});

describe("groupUnmapped", () => {
  it("gathers a student’s lessons into one row and counts them", () => {
    const out = groupUnmapped([
      lesson({ id: "a", lesson_date_iso: "2026-12-01" }),
      lesson({ id: "b", lesson_date_iso: "2026-12-09" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]?.lessonCount).toBe(2);
    expect(out[0]?.studentName).toBe("Will Cato");
    expect(out[0]?.range).toBe("1-9 Dec");
  });

  it("KEYS ON uid, so two children with one name are not merged", () => {
    // The failure this prevents is silent: a merged row looks exactly like a
    // real one, and the admin maps a parent for the wrong child.
    const out = groupUnmapped([
      lesson({ id: "a", uid: "stu-1" }),
      lesson({ id: "b", uid: "stu-2" }),
    ]);
    expect(out).toHaveLength(2);
    expect(out.map((s) => s.uid)).toEqual(["stu-1", "stu-2"]);
  });

  it("does not fold two nameless, uid-less lessons together", () => {
    const out = groupUnmapped([
      lesson({ id: "a", uid: null, student_name: null }),
      lesson({ id: "b", uid: null, student_name: null }),
    ]);
    expect(out).toHaveLength(2);
  });

  it("puts the student with the most lessons first", () => {
    // THE NAMES OPPOSE THE COUNTS DELIBERATELY. With "Ada" on the student who
    // has three lessons, the alphabetical tie-break alone produces the same
    // order and the assertion passes with the count sort deleted - a test that
    // cannot fail. "Zoe" has the three, so only the count can put her first.
    const out = groupUnmapped([
      lesson({ id: "a", uid: "one", student_name: "Ada One" }),
      lesson({ id: "b", uid: "three", student_name: "Zoe Three" }),
      lesson({ id: "c", uid: "three", student_name: "Zoe Three" }),
      lesson({ id: "d", uid: "three", student_name: "Zoe Three" }),
    ]);
    expect(out.map((s) => s.studentName)).toEqual(["Zoe Three", "Ada One"]);
  });

  it("breaks a tie on the name, so the order does not depend on arrival", () => {
    const forwards = groupUnmapped([
      lesson({ id: "a", uid: "b", student_name: "Bea" }),
      lesson({ id: "b", uid: "a", student_name: "Ada" }),
    ]);
    const backwards = groupUnmapped([
      lesson({ id: "b", uid: "a", student_name: "Ada" }),
      lesson({ id: "a", uid: "b", student_name: "Bea" }),
    ]);
    expect(forwards.map((s) => s.studentName)).toEqual(["Ada", "Bea"]);
    expect(backwards.map((s) => s.studentName)).toEqual(["Ada", "Bea"]);
  });

  it("gives a blank name no search term - it would return the whole roster", () => {
    expect(
      groupUnmapped([lesson({ student_name: "   " })])[0]?.search,
    ).toBeNull();
    expect(
      groupUnmapped([lesson({ student_name: null })])[0]?.search,
    ).toBeNull();
  });

  it("searches on the trimmed name", () => {
    expect(
      groupUnmapped([lesson({ student_name: "  Will Cato  " })])[0]?.search,
    ).toBe("Will Cato");
  });

  it("still reports a student whose lessons carry no readable date", () => {
    const out = groupUnmapped([lesson({ lesson_date_iso: null })]);
    expect(out[0]?.lessonCount).toBe(1);
    expect(out[0]?.range).toBeNull();
  });

  it("is empty for an empty list", () => {
    expect(groupUnmapped([])).toEqual([]);
  });
});

describe("summarise", () => {
  it("shows one value alone", () => {
    expect(summarise(["Kenyon Smith", "Kenyon Smith"])).toBe("Kenyon Smith");
  });

  it("shows the first and counts the rest", () => {
    // Six students of 64 had more than one teacher, so this is rare and real.
    // Sorted, so the first shown is the alphabetically first, not whichever
    // lesson happened to be read first.
    expect(summarise(["Marc Joseph", "Kenyon Smith"])).toBe("Kenyon Smith +1");
  });

  it("is null when there is nothing to show, never an empty label", () => {
    expect(summarise([])).toBeNull();
    expect(summarise([null, null])).toBeNull();
    expect(summarise(["   "])).toBeNull();
  });

  it("ignores blanks rather than counting them as a value", () => {
    // "Kenyon Smith +1" where the +1 is an empty string is a lie about the
    // data, and the reader has no way to see it.
    expect(summarise(["Kenyon Smith", "  ", null])).toBe("Kenyon Smith");
  });

  it("trims, so one teacher spelt with a stray space is still one", () => {
    expect(summarise(["Kenyon Smith", " Kenyon Smith "])).toBe("Kenyon Smith");
  });

  it("orders so the same set always reads the same way", () => {
    expect(summarise(["Zoe", "Ada"])).toBe(summarise(["Ada", "Zoe"]));
  });
});

describe("groupUnmapped - the FI and the teacher", () => {
  it("carries both for a student", () => {
    const out = groupUnmapped([lesson()]);
    expect(out[0]?.fiSummary).toBe("ISS");
    expect(out[0]?.teacherSummary).toBe("Kenyon Smith");
  });

  it("counts a second teacher across the student's lessons", () => {
    const out = groupUnmapped([
      lesson({ id: "a", teacher_name: "Kenyon Smith" }),
      lesson({ id: "b", teacher_name: "Marc Joseph" }),
    ]);
    expect(out[0]?.teacherSummary).toBe("Kenyon Smith +1");
  });

  it("is null, not blank, when a lesson carries neither", () => {
    const out = groupUnmapped([lesson({ fi_title: null, teacher_name: null })]);
    expect(out[0]?.fiSummary).toBeNull();
    expect(out[0]?.teacherSummary).toBeNull();
  });
});

describe("groupUnmapped - how long the student has been waiting", () => {
  // THE EARLIEST, NOT THE LATEST. A student taught again yesterday is no less
  // overdue than one whose only lesson was a week ago, and taking the most
  // recent date would reset the age every time they come back.
  it("carries the earliest of the student's lessons, not the most recent", () => {
    const [student] = groupUnmapped([
      lesson({ id: "a", lesson_date_iso: "2026-12-09" }),
      lesson({ id: "b", lesson_date_iso: "2026-12-03" }),
      lesson({ id: "c", lesson_date_iso: "2026-12-06" }),
    ]);
    expect(student?.firstDateIso).toBe("2026-12-03");
  });

  it("carries the one date a single lesson has", () => {
    expect(
      groupUnmapped([lesson({ lesson_date_iso: "2026-11-28" })])[0]
        ?.firstDateIso,
    ).toBe("2026-11-28");
  });

  // Null rather than a guess: no age at all is drawn for this student, which
  // is the honest answer to "how long" when nothing says when.
  it("has no date when none of the lessons carries a readable one", () => {
    expect(
      groupUnmapped([lesson({ lesson_date_iso: null })])[0]?.firstDateIso,
    ).toBeNull();
  });

  it("ignores the unreadable ones and keeps the earliest that is readable", () => {
    const [student] = groupUnmapped([
      lesson({ id: "a", lesson_date_iso: null }),
      lesson({ id: "b", lesson_date_iso: "2026-12-04" }),
    ]);
    expect(student?.firstDateIso).toBe("2026-12-04");
  });
});
