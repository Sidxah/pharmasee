import { useEffect } from "react";
import { act, fireEvent, render as mount, screen, waitFor, cleanup, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import { LanguagePageTitle } from "@/components/app/LanguagePageTitle";
import { Button } from "@/components/ui/button";
import { CitationChip } from "@/components/verdict/CitationChip";
import { ResultPage } from "@/routes/result";
import { defaultSelectedVaccines, changedVaccines, groupVerdicts } from "@/components/verdict/presentation";
import { translate } from "@/i18n/ui";
import * as facade from "@/lib/engine";
import type { BookletReview, ConsultationResult, PatientInput, VaccineId, VerdictStatus } from "@/lib/contracts";
import { reevaluateInput } from "@/components/verdict/reevaluate";
import { mockDemoBooklets } from "@/mocks/booklets";

const seniorInput = (): PatientInput => ({ ...facade.newPatientInput(), ageYears: 67, pharmacyCanton: "NE", requestedVaccines: ["pneumococcal", "zoster"], hasVaccinationRecord: "yes" });
const seniorResult = () => facade.evaluateConsultation(seniorInput());

async function openResult(initial: ConsultationResult | null = seniorResult(), review: BookletReview | null = null) {
  function Shell() {
    const state = useAppState();
    useEffect(() => { state.setResult(initial); state.setPatientInput(initial?.input ?? null); state.setBookletReview(review); }, []);
    return <><LanguagePageTitle /><Button onClick={() => state.setLang("fr")}>FR</Button><Button onClick={() => state.setLang("de")}>DE</Button><output aria-label="result-state">{JSON.stringify({ result: state.result, selected: state.selectedVaccines, input: state.patientInput })}</output><Outlet /></>;
  }
  const root = createRootRoute({ component: Shell });
  const result = createRoute({ getParentRoute: () => root, path: "/result", component: ResultPage });
  const consultation = createRoute({ getParentRoute: () => root, path: "/consultation", component: () => <h1>Consultation</h1> });
  const booklet = createRoute({ getParentRoute: () => root, path: "/booklet", component: () => <h1>Booklet</h1> });
  const explain = createRoute({ getParentRoute: () => root, path: "/explain", component: () => <h1>Patient</h1> });
  const router = createRouter({ routeTree: root.addChildren([result, consultation, booklet, explain]), history: createMemoryHistory({ initialEntries: ["/result"] }) });
  mount(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("heading", { level: 1, name: translate("de", "page.result") });
  return router;
}
function state(): { result: ConsultationResult | null; selected: VaccineId[]; input: PatientInput | null } {
  return JSON.parse(screen.getByLabelText("result-state").textContent ?? "{}");
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: () => {} }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function resultWithStatus(status: VerdictStatus): ConsultationResult {
  const result = seniorResult();
  const verdict = result.verdicts.find((v) => v.vaccine === "pneumococcal");
  if (!verdict) throw new Error("Missing pneumococcal verdict");
  return { ...result, verdicts: [{ ...verdict, status }] };
}

describe("Patient-sheet display rules", () => {
  it.each(["due", "booster_due", "catch_up_needed", "not_yet_due"] as const)("selects %s by default", (status) => {
    expect(defaultSelectedVaccines(resultWithStatus(status))).toEqual(["pneumococcal"]);
  });
  it.each(["up_to_date", "information_missing", "not_indicated"] as const)("does not select %s by default", (status) => {
    expect(defaultSelectedVaccines(resultWithStatus(status))).toEqual([]);
  });
  it("keeps requested and other vaccines in the engine's order", () => {
    const result = seniorResult();
    const grouped = groupVerdicts(result.verdicts);
    expect(grouped.requested.map((v) => v.vaccine)).toEqual(["pneumococcal", "zoster"]);
    expect(grouped.other.map((v) => v.vaccine)).toEqual(["dtp_booster", "influenza", "covid19", "tbe", "rsv", "meningococcal"]);
  });
  it("flags a changed permission code when the canton changes from NE to ZH", () => {
    const previous = seniorResult();
    const next = facade.evaluateConsultation({ ...previous.input, pharmacyCanton: "ZH" });
    expect(previous.verdicts.find((v) => v.vaccine === "pneumococcal")?.permission).toBe("doctor_needed");
    expect(next.verdicts.find((v) => v.vaccine === "pneumococcal")?.permission).toBe("pharmacy_may_vaccinate");
    expect(changedVaccines(previous, next)).toContain("pneumococcal");
  });
  it("keeps all eight cards in the engine order when none was requested", async () => {
    const result = facade.evaluateConsultation({ ...seniorInput(), requestedVaccines: [] });
    expect(result.verdicts.every((v) => !v.requested)).toBe(true);
    const grouped = groupVerdicts(result.verdicts);
    expect(grouped.requested.map((v) => v.vaccine)).toEqual(result.verdicts.map((v) => v.vaccine));
    expect(grouped.other).toEqual([]);
    await openResult(result);
    expect(screen.getAllByRole("article")).toHaveLength(8);
    for (const verdict of result.verdicts) expect(screen.getByRole("article", { name: translate("de", `vaccine.${verdict.vaccine}`) })).toBeVisible();
  });
  it("flags status changes but ignores changes to reasons and dates alone", () => {
    const previous = resultWithStatus("due");
    expect(changedVaccines(previous, resultWithStatus("booster_due"))).toEqual(["pneumococcal"]);
    expect(changedVaccines(previous, { ...previous, verdicts: previous.verdicts.map((v) => ({ ...v, reasons: [], nextDoseDate: "2026-12-15" })) })).toEqual([]);
  });
});

describe("Result interactions", () => {
  it("answers a result question through the consultation facade and replaces the stored result", async () => {
    const input = { ...facade.newPatientInput(), ageYears: 55, pharmacyCanton: "ZH" as const, requestedVaccines: ["influenza", "zoster"] as VaccineId[] };
    const result = facade.evaluateConsultation(input);
    const question = result.followUps[0];
    if (!question) throw new Error("Missing follow-up");
    await openResult(result);
    const apply = vi.spyOn(facade, "applyAnswer");
    const evaluate = vi.spyOn(facade, "evaluateConsultation");
    const booklet = vi.spyOn(facade, "evaluateBooklet");
    const block = screen.getByRole("region", { name: translate("de", "result.openQuestions") });
    const yes = within(block).getAllByRole("button", { name: translate("de", "answer.yes") })[0];
    if (!yes) throw new Error("Missing yes answer");
    fireEvent.click(yes);
    expect(apply).toHaveBeenCalledWith(result.input, question, "yes");
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(booklet).not.toHaveBeenCalled();
    const expected = facade.applyAnswer(result.input, question, "yes");
    expect(state().input).toEqual(expected);
    expect(state().result).toEqual(facade.evaluateConsultation(expected));
    const changed = changedVaccines(result, facade.evaluateConsultation(expected));
    expect(changed).toContain("zoster");
    expect(within(screen.getByRole("article", { name: translate("de", "vaccine.zoster") })).getByRole("status")).toHaveTextContent(translate("de", "result.changed"));
    expect(Object.keys(localStorage)).toEqual(["vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
  });
  it("hides open questions when the engine returns none", async () => {
    await openResult({ ...seniorResult(), followUps: [] });
    expect(screen.queryByRole("region", { name: translate("de", "result.openQuestions") })).toBeNull();
  });
  it("keeps the previous booklet result when answering without its stored review", async () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B1");
    if (!review) throw new Error("Missing B1 review");
    const initial = facade.evaluateBooklet(review, { ...facade.newPatientInput(), birthDate: "1992-03-14", pharmacyCanton: "ZH", fromBookletId: "B1" });
    await openResult(initial);
    const apply = vi.spyOn(facade, "applyAnswer");
    const consultation = vi.spyOn(facade, "evaluateConsultation");
    const booklet = vi.spyOn(facade, "evaluateBooklet");
    const block = screen.getByRole("region", { name: translate("de", "result.openQuestions") });
    const no = within(block).getAllByRole("button", { name: translate("de", "answer.no") })[0];
    if (!no) throw new Error("Missing follow-up answer");
    fireEvent.click(no);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(consultation).not.toHaveBeenCalled();
    expect(booklet).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeVisible();
    expect(state().result).toEqual(initial);
    expect(state().input).toEqual(initial.input);
  });
  it("never evaluates booklet input as consultation when its review is missing or mismatched", () => {
    const input = { ...facade.newPatientInput(), fromBookletId: "B1" };
    const consultation = vi.spyOn(facade, "evaluateConsultation");
    const booklet = vi.spyOn(facade, "evaluateBooklet");
    expect(() => reevaluateInput(input, null)).toThrow("Matching booklet review unavailable");
    const mismatch = mockDemoBooklets().find((review) => review.reading.bookletId === "B2");
    if (!mismatch) throw new Error("Missing B2 review");
    expect(() => reevaluateInput(input, mismatch)).toThrow("Matching booklet review unavailable");
    expect(consultation).not.toHaveBeenCalled();
    expect(booklet).not.toHaveBeenCalled();
  });
  it("preserves the booklet review and birth date when applying fact-sheet changes", async () => {
    const review = mockDemoBooklets().find((item) => item.reading.bookletId === "B1");
    if (!review) throw new Error("Missing B1 review");
    const initial = facade.evaluateBooklet(review, { ...facade.newPatientInput(), birthDate: "1992-03-14", pharmacyCanton: "NE", fromBookletId: "B1" });
    await openResult(initial, review);
    fireEvent.click(screen.getByRole("button", { name: translate("de", "result.changeFact") }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("combobox", { name: translate("de", "header.canton") }));
    fireEvent.click(await screen.findByRole("option", { name: /ZH.*Zürich/ }));
    const booklet = vi.spyOn(facade, "evaluateBooklet");
    const consultation = vi.spyOn(facade, "evaluateConsultation");
    fireEvent.click(within(sheet).getByRole("button", { name: translate("de", "common.apply") }));
    expect(booklet).toHaveBeenCalledWith(review, expect.objectContaining({ birthDate: "1992-03-14", ageYears: null, pharmacyCanton: "ZH", fromBookletId: "B1" }));
    expect(consultation).not.toHaveBeenCalled();
    expect(state().input?.birthDate).toBe("1992-03-14");
    expect(state().input?.ageYears).toBeNull();
  });
  it("reevaluates sheet edits via the facade, preserves a deselection and keeps patient facts private", async () => {
    const evaluate = vi.spyOn(facade, "evaluateConsultation");
    const parsed = await facade.parseQuestion("67 Jahre, Kanton NE, Pneumokokken und Gürtelrose", "de");
    expect(parsed.ageYears).toBe(67);
    expect(parsed.canton).toBe("NE");
    expect(parsed.vaccines).toEqual(["zoster", "pneumococcal"]);
    const router = await openResult(facade.evaluateConsultation({ ...facade.newPatientInput(), ageYears: parsed.ageYears, pharmacyCanton: parsed.canton, requestedVaccines: parsed.vaccines, hasVaccinationRecord: "yes" }));
    const pneumo = screen.getByRole("article", { name: translate("de", "vaccine.pneumococcal") });
    const expected = seniorResult().verdicts.find((v) => v.vaccine === "pneumococcal");
    if (!expected) throw new Error("Missing verdict");
    expect(expected.needsDoctor).toBe(true);
    expect(expected.conflicts.some((c) => c.impactsThisPatient)).toBe(true);
    fireEvent.click(within(pneumo).getByRole("checkbox"));
    expect(state().selected).not.toContain("pneumococcal");
    fireEvent.click(screen.getByRole("button", { name: translate("de", "result.changeFact") }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("combobox", { name: translate("de", "header.canton") }));
    fireEvent.click(await screen.findByRole("option", { name: /ZH.*Zürich/ }));
    evaluate.mockClear();
    fireEvent.click(within(sheet).getByRole("button", { name: translate("de", "common.apply") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(evaluate.mock.calls[0]?.[0].pharmacyCanton).toBe("ZH");
    expect(state().result?.verdicts.find((v) => v.vaccine === "pneumococcal")?.permission).toBe("pharmacy_may_vaccinate");
    expect(state().selected).not.toContain("pneumococcal");
    expect(state().input?.ageYears).toBe(67);
    expect(within(screen.getByRole("article", { name: translate("de", "vaccine.pneumococcal") })).getByRole("status")).toHaveTextContent(translate("de", "result.changed"));
    expect(router.state.location.searchStr).toBe("");
    expect(Object.keys(localStorage)).toEqual(["vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
  });
  it("cancels a draft without replacing the stored result", async () => {
    await openResult();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "result.changeFact") }));
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "55" } });
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.cancel") }));
    expect(state().result?.input.ageYears).toBe(67);
  });
  it("updates an engine-provided follow-up via applyAnswer in the sheet", async () => {
    const input = { ...facade.newPatientInput(), ageYears: 55, pharmacyCanton: "ZH" as const, requestedVaccines: ["influenza", "zoster"] as VaccineId[] };
    await openResult(facade.evaluateConsultation(input));
    const apply = vi.spyOn(facade, "applyAnswer");
    fireEvent.click(screen.getByRole("button", { name: translate("de", "result.changeFact") }));
    const sheet = await screen.findByRole("dialog");
    const immunoGroup = within(sheet).getAllByRole("group").find((element) => element.getAttribute("aria-labelledby") === "followup-fu.immunodeficiency");
    if (!immunoGroup) throw new Error("No immunodeficiency question");
    fireEvent.click(within(immunoGroup).getByRole("button", { name: translate("de", "answer.yes") }));
    expect(apply).toHaveBeenCalledTimes(1);
    fireEvent.click(within(sheet).getByRole("button", { name: translate("de", "common.apply") }));
    expect(state().input?.situations.immunodeficiency).toBe("yes");
  });
  it("uses selection to enable explain, navigates without patient URL data, and resets all patient state", async () => {
    const router = await openResult(resultWithStatus("due"));
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(state().selected).toEqual([]);
    expect(screen.getByRole("button", { name: translate("de", "result.explain") })).toBeDisabled();
    fireEvent.click(checkbox);
    expect(state().selected).toEqual(["pneumococcal"]);
    fireEvent.click(screen.getByRole("button", { name: translate("de", "result.explain") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/explain"));
    expect(router.state.location.searchStr).toBe("");
    await act(async () => { await router.navigate({ to: "/result" }); });
    fireEvent.click(await screen.findByRole("button", { name: translate("de", "app.newConsultation") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/consultation"));
    expect(state()).toEqual({ result: null, selected: [], input: null });
  });
  it("switches the browser title with UI language without changing patient facts", async () => {
    await openResult();
    const originalTitle = document.title;
    const input = state().input;
    fireEvent.click(screen.getByRole("button", { name: "FR" }));
    await waitFor(() => expect(document.title).toBe(`${translate("fr", "page.result")} | ${translate("fr", "app.name")}`));
    expect(document.title).not.toBe(originalTitle);
    expect(state().input).toEqual(input);
    fireEvent.click(screen.getByRole("button", { name: "DE" }));
    expect(document.title).toBe(originalTitle);
  });

  it("does not offer partial verdict selection after a refusal", async () => {
    const parsed = await facade.parseQuestion("Welche Marke ist besser?", "de");
    if (!parsed.refusal) throw new Error("Missing refusal");
    const result = { ...seniorResult(), refusal: parsed.refusal };
    await openResult(result);
    expect(defaultSelectedVaccines(result)).toEqual([]);
    expect(state().selected).toEqual([]);
    expect(screen.queryByRole("checkbox")).toBe(null);
    expect(screen.getByRole("button", { name: translate("de", "result.explain") })).toBeDisabled();
  });
});


describe("Citation interactions", () => {
  it("opens the supplied source passage unchanged in both UI languages and dismisses with Escape", async () => {
    const citation = seniorResult().verdicts.find((v) => v.vaccine === "pneumococcal")?.conflicts[0]?.conflict.values[0]?.citation;
    if (!citation) throw new Error("Missing conflict citation");
    const source = citation;
    function Sample() {
      const state = useAppState();
      return <><Button onClick={() => state.setLang("fr")}>FR</Button><CitationChip citation={source} /></>;
    }
    mount(<AppStateProvider><Sample /></AppStateProvider>);
    const trigger = screen.getByRole("button", { name: (name) => name.startsWith(citation.title) });
    fireEvent.click(trigger);
    const popover = await screen.findByRole("dialog");
    // This is source payload integrity, not a translation or wording assertion: the first passage is the one
    // the facade gives for the screen language, and the stored passage stays in the popover, unchanged.
    const passages = () => [...popover.querySelectorAll("blockquote")].map((block) => block.textContent);
    expect(passages()[0]).toBe(facade.passageFor(citation, "de").shown.quote);
    expect(passages()).toContain(citation.quote);
    fireEvent.click(screen.getByRole("button", { name: "FR" }));
    expect(passages()[0]).toBe(facade.passageFor(citation, "fr").shown.quote);
    expect(passages()).toContain(citation.quote);
    fireEvent.keyDown(popover, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
  });
});
