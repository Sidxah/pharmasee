import { describe, expect, it } from "vitest";

import { addDays, addDuration, addMonths, addYears, ageOn, isIsoDay, lastYearlyMark, parseIso, partialBounds } from "./dates";
import { evaluateReadings, isCertain, readings } from "./uncertain";

describe("dates: calendar arithmetic on ISO strings", () => {
  it("parses calendar days only", () => {
    expect(parseIso("2026-12-05")).toEqual({ y: 2026, m: 12, d: 5 });
    expect(parseIso("2026-02-30")).toBeNull();
    expect(parseIso("2025-02-29")).toBeNull();
    expect(parseIso("2024-02-29")).not.toBeNull();
    expect(parseIso("2026-12")).toBeNull();
    expect(isIsoDay("1977")).toBe(false);
    expect(isIsoDay(null)).toBe(false);
  });

  it("adds months and clamps to the end of a shorter month", () => {
    expect(addMonths("2026-10-15", 2)).toBe("2026-12-15");
    expect(addMonths("2025-11-03", 6)).toBe("2026-05-03");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
  });

  it("adds years, including from 29 February", () => {
    expect(addYears("2004-09-07", 20)).toBe("2024-09-07");
    expect(addYears("2004-02-29", 1)).toBe("2005-02-28");
    expect(addYears("2004-02-29", 4)).toBe("2008-02-29");
    expect(addYears("2026-12-05", -67)).toBe("1959-12-05");
  });

  it("adds days across months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2025-02-28", 1)).toBe("2025-03-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2000-01-01", 366)).toBe("2001-01-01");
    expect(addDuration("2026-01-31", { months: 1, weeks: 1, days: 1 })).toBe("2026-03-08");
  });

  it("counts completed years from the birthday itself", () => {
    expect(ageOn("1959-08-02", "2004-09-07")).toBe(45);
    expect(ageOn("1959-08-02", "2026-08-01")).toBe(66);
    expect(ageOn("1959-08-02", "2026-08-02")).toBe(67);
    expect(ageOn("2004-02-29", "2025-02-28")).toBe(20);
    expect(ageOn("2004-02-29", "2025-03-01")).toBe(21);
  });

  it("gives the bounds of a partial date", () => {
    expect(partialBounds("1977")).toEqual({ earliest: "1977-01-01", latest: "1977-12-31" });
    expect(partialBounds("2024-02")).toEqual({ earliest: "2024-02-01", latest: "2024-02-29" });
    expect(partialBounds("2016-11-19")).toEqual({ earliest: "2016-11-19", latest: "2016-11-19" });
    expect(partialBounds("2016-13")).toBeNull();
    expect(partialBounds("19.11.16")).toBeNull();
  });

  it("finds the last yearly mark on or before a day", () => {
    expect(lastYearlyMark("10-15", "2026-12-05")).toBe("2026-10-15");
    expect(lastYearlyMark("10-15", "2026-10-15")).toBe("2026-10-15");
    expect(lastYearlyMark("10-15", "2026-10-14")).toBe("2025-10-15");
    expect(lastYearlyMark("start_of_flu_wave", "2026-12-05")).toBeNull();
  });
});

describe("uncertain: partial and ambiguous dates are evaluated at their bounds", () => {
  const entry = (date: string | null, dateAlternatives: string[] = []) => ({ date, dateAlternatives });

  it("lists the possible days of an entry", () => {
    expect(readings(entry("2004-09-07"))).toEqual(["2004-09-07"]);
    expect(readings(entry("1977"))).toEqual(["1977-01-01", "1977-12-31"]);
    expect(readings(entry(null, ["2016-11-19", "2016-01-19"]))).toEqual(["2016-01-19", "2016-11-19"]);
    expect(readings(entry(null))).toEqual([]);
    expect(isCertain(entry("2004-09-07"))).toBe(true);
    expect(isCertain(entry("1977"))).toBe(false);
  });

  it("keeps an answer only when every reading agrees", () => {
    const same = (a: boolean, b: boolean) => a === b;
    const due = (day: string) => addYears(day, 10) <= "2026-12-05";
    expect(evaluateReadings(["2016-01-19", "2016-11-19"], due, same).agreed).toBe(true);
    expect(evaluateReadings(["2016-01-19", "2017-11-19"], due, same).agreed).toBe(false);
    expect(evaluateReadings([], due, same).agreed).toBe(false);
  });
});
