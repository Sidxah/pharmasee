/** Childhood doses of a booklet (pack README: read, not counted for adult recommendations). Fictional entries. */
import { describe, expect, it } from "vitest";
import type { BookletReview, InterpretedBookletEntry, IsoDate, PatientInput, VaccineId } from "@/lib/contracts";
import { officialKb } from "@/engine/__fixtures__/test-kb";
import { mockDemoBooklets } from "@/mocks/booklets";
import { adultAgeOf, inputFromBooklet } from "./booklet";

const base = mockDemoBooklets()[0] as BookletReview;
const template = base.entries[0] as InterpretedBookletEntry;
const entry = (id: string, vaccine: VaccineId, dateIso: IsoDate): InterpretedBookletEntry => ({
  ...template,
  line: { ...template.line, id },
  vaccine,
  antigens: [],
  dateIso,
  dateAlternatives: [],
  documented: true,
  confirmation: "confirmed",
  correction: null,
});
const review: BookletReview = {
  ...base,
  birthDate: "1996-02-01",
  entries: [
    entry("pcv-baby", "pneumococcal", "1996-04-04"),
    entry("tbe-child", "tbe", "2000-05-04"),
    entry("dt-13", "dtp_booster", "2009-09-22"),
    { ...entry("hexa-baby", "pneumococcal", "1996-06-02"), vaccine: null, antigens: ["diphtheria", "tetanus", "pertussis"] },
    entry("tbe-adult", "tbe", "2017-05-03"),
  ],
};
const input = { birthDate: null, pharmacyCanton: null, residenceCanton: null } as unknown as PatientInput;

describe("childhood doses", () => {
  it("the adult age comes from the knowledge base (N-min-age), not from the code", () => {
    expect(adultAgeOf(officialKb)).toBe(Number(/\d+/.exec(officialKb.nationalRules.find((rule) => rule.id === "N-min-age")!.ruleText)![0]));
  });

  it("doses before that birthday are listed but not counted, except the dT booster", () => {
    const history = inputFromBooklet(review, input, adultAgeOf(officialKb)).history;
    const counted = Object.fromEntries(history.map((item) => [item.id, item.documented]));
    expect(counted).toEqual({ "pcv-baby": false, "tbe-child": false, "dt-13": true, "hexa-baby": true, "tbe-adult": true });
  });

  it("without a birth date or an adult age, every dose counts", () => {
    expect(inputFromBooklet({ ...review, birthDate: null }, input, adultAgeOf(officialKb)).history.every((item) => item.documented)).toBe(true);
    expect(inputFromBooklet(review, input, null).history.every((item) => item.documented)).toBe(true);
  });
});
