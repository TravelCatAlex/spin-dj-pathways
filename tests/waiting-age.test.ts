import { afterEach, describe, expect, it } from "vitest";

import {
  daysWaiting,
  oldestWaiting,
  waitingLabel,
} from "../app/lib/waiting-age";

const TODAY = "2026-12-10";

describe("daysWaiting", () => {
  it("counts whole days back", () => {
    expect(daysWaiting("2026-12-06", TODAY)).toBe(4);
  });

  it("is zero on the day itself", () => {
    expect(daysWaiting(TODAY, TODAY)).toBe(0);
  });

  it("counts across a month boundary", () => {
    expect(daysWaiting("2026-11-28", TODAY)).toBe(12);
  });

  it("counts across a year boundary", () => {
    expect(daysWaiting("2025-12-31", "2026-01-01")).toBe(1);
  });

  it("has no age without a date to count from", () => {
    expect(daysWaiting("2026-12-06", null)).toBeNull();
  });

  it("has no age without a date to count", () => {
    expect(daysWaiting(null, TODAY)).toBeNull();
  });

  it("refuses anything that is not a plain date", () => {
    expect(daysWaiting("6 Dec 2026", TODAY)).toBeNull();
    expect(daysWaiting("2026-12-06T20:30:00", TODAY)).toBeNull();
    expect(daysWaiting("2026-12-06", "today")).toBeNull();
  });

  // Not clamped: a caller that wants to say "today" can, and one that wants to
  // notice two clocks disagreeing still can.
  it("reports a future date as negative rather than hiding it", () => {
    expect(daysWaiting("2026-12-11", TODAY)).toBe(-1);
  });
});

/**
 * THE RULE THIS MODULE EXISTS FOR, and the one test that can fail when it is
 * broken.
 *
 * These dates are plain calendar dates. Reading them through a local `Date` is
 * wrong wherever a daylight-saving change falls between the two - and wrong
 * nowhere else, which is what makes it so easy to write and so hard to notice:
 * on a machine in a zone that never changes its clocks, the broken version
 * agrees with the correct one every time.
 *
 * So this runs the same subtraction in several zones, one of which does change
 * its clocks in the window. Measured: with local parsing, Auckland reads 25 Sep
 * to 5 Oct 2026 as NINE days and 1 Apr to 10 Apr as TEN. The page is rendered
 * on a server whose timezone nobody here chose, so "it is right in ours" is not
 * a property worth having.
 */
describe("daysWaiting - the same answer in every timezone", () => {
  const ORIGINAL = process.env.TZ;
  afterEach(() => {
    process.env.TZ = ORIGINAL;
  });

  const ZONES = [
    "UTC",
    "America/New_York",
    "Asia/Calcutta",
    "Pacific/Auckland",
  ] as const;

  it("counts ten days over a spring-forward weekend", () => {
    for (const zone of ZONES) {
      process.env.TZ = zone;
      expect([zone, daysWaiting("2026-09-25", "2026-10-05")]).toEqual([
        zone,
        10,
      ]);
    }
  });

  it("counts nine days over an autumn-back weekend", () => {
    for (const zone of ZONES) {
      process.env.TZ = zone;
      expect([zone, daysWaiting("2026-04-01", "2026-04-10")]).toEqual([
        zone,
        9,
      ]);
    }
  });
});

describe("waitingLabel", () => {
  it("says the number of days", () => {
    expect(waitingLabel(4)).toBe("4 days");
  });

  it("does not say 1 days", () => {
    expect(waitingLabel(1)).toBe("1 day");
  });

  it("says today rather than 0 days", () => {
    expect(waitingLabel(0)).toBe("today");
  });

  it("says today for a date that has not arrived, not a negative age", () => {
    expect(waitingLabel(-1)).toBe("today");
  });

  it("has nothing to say with no age", () => {
    expect(waitingLabel(null)).toBeNull();
  });

  it("keeps counting in days however many there are", () => {
    expect(waitingLabel(45)).toBe("45 days");
  });
});

describe("oldestWaiting", () => {
  it("is the longest wait in the set, not the first or the last", () => {
    expect(
      oldestWaiting(["2026-12-09", "2026-12-03", "2026-12-07"], TODAY),
    ).toBe(7);
  });

  // A row with no date says nothing about how long anything has waited.
  // Counting it as today would quietly shrink the oldest wait on the page.
  it("skips unreadable dates rather than counting them as today", () => {
    expect(oldestWaiting([null, "2026-12-06", "rubbish"], TODAY)).toBe(4);
  });

  it("has no answer when nothing in the set is a date", () => {
    expect(oldestWaiting([null, "rubbish"], TODAY)).toBeNull();
  });

  it("has no answer for an empty set", () => {
    expect(oldestWaiting([], TODAY)).toBeNull();
  });

  it("has no answer with no date to count from", () => {
    expect(oldestWaiting(["2026-12-06"], null)).toBeNull();
  });
});
