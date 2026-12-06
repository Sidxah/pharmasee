import { describe, expect, it } from "vitest";
import type { BookletReview, IsoDate } from "@/lib/contracts";
import { interpretReading, unavailableReading } from "@/engine/booklet-interpret";
import { confirmAllPending, confirmBirthDate, pendingCount } from "./review";

const base = interpretReading({ ...unavailableReading(["a.jpg"], null, "ok"), status: "ok" }, "2026-12-05" as IsoDate);
const doubtful: BookletReview = {
  ...base,
  birthDate: "1959-03-12" as IsoDate,
  reading: { ...base.reading, headerWarnings: [{ field: "birthDate", reason: "multiple_readings" }, { field: "postcode", reason: "low_confidence" }] },
};

describe("doubtful birth date", () => {
  it("waits for the pharmacist like a line, until confirmed; the postcode warning stays", () => {
    expect(pendingCount(doubtful)).toBe(1);
    const confirmed = confirmBirthDate(doubtful);
    expect(pendingCount(confirmed)).toBe(0);
    expect(confirmed.reading.headerWarnings).toEqual([{ field: "postcode", reason: "low_confidence" }]);
    expect(pendingCount(confirmAllPending(doubtful))).toBe(0);
  });

  it("no birth date read: nothing to confirm (the engine asks the age instead)", () => {
    expect(pendingCount({ ...doubtful, birthDate: null })).toBe(0);
  });
});
