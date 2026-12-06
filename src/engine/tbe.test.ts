/**
 * TBE rule rows (T17), read from knowledge.json. Expected answers: CASE.md acceptance tests 2, 5 and
 * 10, in DE and FR. Patients are fictional.
 */
import { describe, expect, it } from "vitest";

import { render } from "@/i18n/answers";
import type { HistoryEntry, PatientInput } from "@/lib/contracts";
import { cardOf, dose, input, kb, officialKb, TODAY } from "./__fixtures__/test-kb";
import { evaluate } from "./evaluate";

const run = (overrides: Partial<PatientInput>) => evaluate(input(overrides), kb, TODAY);
const tbe = (date: string, extra: Partial<HistoryEntry> = {}) => dose("tbe", date, { antigens: ["tbe"], ...extra });

describe("TBE rows in knowledge.json", () => {
  it("are official rows, validated by the pipeline", () => {
    const rows = officialKb.rules.filter((rule) => rule.vaccine === "tbe");
    expect(rows.map((rule) => rule.type)).toEqual(expect.arrayContaining(["exposure", "dose_count", "booster_every_n_years", "insurance_coverage"]));
    expect(rows.every((rule) => rule.reviewStatus !== "proposed")).toBe(true);
  });

  it("CASE test 2: 3 doses, last one '19/11.16' (Jan or Nov 2016) -> booster due under both readings, D01 p22", () => {
    const history = [
      tbe("2015-04-03"),
      tbe("2015-05-08"),
      { ...tbe("2016-01-19"), date: null, datePrecision: "unknown" as const, dateAlternatives: ["2016-01-19", "2016-11-19"] },
    ];
    const card = cardOf(run({ ageYears: null, birthDate: "1992-03-14", residenceCanton: "ZH", pharmacyCanton: "ZH", hasVaccinationRecord: "yes", history }).verdicts, "tbe");
    expect(card.status).toBe("booster_due");
    expect(card.citations.some((item) => item.docId === "D01" && item.page === 22)).toBe(true);
  });

  it("CASE test 5: two doses in 2020, dose 3 at 6-12 months missing -> catch-up needed", () => {
    const card = cardOf(
      run({ ageYears: null, birthDate: "1981-01-23", residenceCanton: "VS", pharmacyCanton: "VS", hasVaccinationRecord: "yes", history: [tbe("2020-04-02"), tbe("2020-05-04")] }).verdicts,
      "tbe",
    );
    expect(card.status).toBe("catch_up_needed");
    for (const lang of ["de", "fr"] as const) expect(card.reasons.map((item) => render(item, lang)).join(" ").length).toBeGreaterThan(0);
  });

  it("CASE test 10: TI resident -> lives_or_stays_in_tbe_risk_area affects TBE verdict; TI allows TBE", () => {
    const result = run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", hasVaccinationRecord: "yes", requestedVaccines: ["tbe"] });
    // The question should be asked or the verdict should depend on the answer
    const result_no_risk = run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", hasVaccinationRecord: "yes", requestedVaccines: ["tbe"], situations: { lives_or_stays_in_tbe_risk_area: "no" } });
    const result_yes_risk = run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", hasVaccinationRecord: "yes", requestedVaccines: ["tbe"], situations: { lives_or_stays_in_tbe_risk_area: "yes" } });
    // The verdicts should differ based on the answer to the risk area question
    expect(cardOf(result_yes_risk.verdicts, "tbe").status).not.toBe(cardOf(result_no_risk.verdicts, "tbe").status);
    expect(cardOf(result.verdicts, "tbe").permission).toBe("pharmacy_may_vaccinate");
  });

  it("TI resident who never stays in a risk area: not indicated", () => {
    const card = cardOf(
      run({ ageYears: 40, residenceCanton: "TI", pharmacyCanton: "TI", hasVaccinationRecord: "yes", situations: { lives_or_stays_in_tbe_risk_area: "no" } }).verdicts,
      "tbe",
    );
    expect(card.status).toBe("not_indicated");
  });

  it("BE resident, never vaccinated: due, covered from 3 years (D02 4.11)", () => {
    const card = cardOf(run({ ageYears: 40, residenceCanton: "BE", pharmacyCanton: "BE", hasVaccinationRecord: "yes" }).verdicts, "tbe");
    expect(card.status).toBe("due");
    expect(card.insuranceCoverage.status).toBe("covered");
  });
});
