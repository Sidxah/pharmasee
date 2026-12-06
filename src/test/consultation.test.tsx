import { fireEvent, render as mount, screen, waitFor, cleanup, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import { Button } from "@/components/ui/button";
import { ConsultationWorkspace, type ConsultationOperations } from "@/components/consultation/ConsultationWorkspace";
import { hasRequiredFacts, validAge, validBirthDate } from "@/components/consultation/facts";
import { ResultPage } from "@/routes/result";
import { translate } from "@/i18n/ui";
import { newPatientInput, applyAnswer, parseQuestion, getFollowUpQuestions, evaluateConsultation, render } from "@/lib/engine";
import type { ConsultationResult, ParsedQuestion, PatientInput } from "@/lib/contracts";

const operations = { newPatientInput, applyAnswer, parseQuestion, getFollowUpQuestions, evaluateConsultation, render };

function Shell() {
  const state = useAppState();
  return <><Button onClick={() => state.setLang("fr")}>FR</Button><Button onClick={() => state.setLang("de")}>DE</Button><Button onClick={() => state.setPharmacyCanton("ZH")}>ZH</Button><output aria-label="state">{JSON.stringify({ input: state.patientInput, result: state.result, pending: state.pendingQuestion })}</output><Outlet /></>;
}

/** Entry used by these tests: a link that hands one example question to the consultation in memory
 * (what the previous home page did; the home page is now the V3 form, tested in flow.test.tsx). */
function ExampleEntry() {
  const { lang, setPendingQuestion } = useAppState();
  const question = translate(lang, "home.ex1");
  return <><h1>Start</h1><Link to="/consultation" onClick={() => setPendingQuestion(question)}>{question}</Link></>;
}

async function openApp(port: ConsultationOperations = operations, path = "/") {
  const root = createRootRoute({ component: Shell });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: ExampleEntry });
  const consultation = createRoute({ getParentRoute: () => root, path: "/consultation", component: () => <ConsultationWorkspace operations={port} /> });
  const result = createRoute({ getParentRoute: () => root, path: "/result", component: ResultPage });
  const booklet = createRoute({ getParentRoute: () => root, path: "/booklet", component: () => null });
  const how = createRoute({ getParentRoute: () => root, path: "/how-it-works", component: () => null });
  const router = createRouter({ routeTree: root.addChildren([home, consultation, result, booklet, how]), history: createMemoryHistory({ initialEntries: [path] }) });
  mount(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("heading", { level: 1 });
  return router;
}

function state(): { input: PatientInput | null; result: ConsultationResult | null; pending: string | null } {
  return JSON.parse(screen.getByLabelText("state").textContent ?? "{}");
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(cleanup);

describe("Consultation form rules", () => {
  it("accepts age zero and the upper limit 120", () => {
    expect(validAge(0)).toBe(true);
    expect(validAge(120)).toBe(true);
    expect(validAge(-1)).toBe(false);
    expect(validAge(121)).toBe(false);
    expect(validAge(55.5)).toBe(false);
    expect(validAge(null)).toBe(false);
  });

  it("requires age or a valid birth date plus pharmacy canton", () => {
    const input = newPatientInput();
    expect(hasRequiredFacts({ ...input, ageYears: 0, pharmacyCanton: "ZH" })).toBe(true);
    expect(hasRequiredFacts({ ...input, ageYears: 55 })).toBe(false);
    expect(hasRequiredFacts({ ...input, pharmacyCanton: "ZH" })).toBe(false);
    expect(hasRequiredFacts({ ...input, birthDate: "1971-12-05", pharmacyCanton: "ZH" })).toBe(true);
  });

  it("converts Swiss dates without computing age and rejects nonexistent calendar days", () => {
    expect(validBirthDate("05.12.1971")).toBe("1971-12-05");
    expect(validBirthDate("29.02.2024")).toBe("2024-02-29");
    expect(validBirthDate("31.02.1971")).toBe(null);
    expect(validBirthDate("29.02.2025")).toBe(null);
  });

  it.each(["de", "fr"] as const)("prefills example 1, accepts unknown, preserves answers across languages and evaluates in memory (%s)", async (lang) => {
    const evaluate = vi.fn(evaluateConsultation);
    const router = await openApp({ ...operations, evaluateConsultation: evaluate });
    fireEvent.click(screen.getByRole("button", { name: lang.toUpperCase() }));
    fireEvent.click(screen.getByRole("link", { name: translate(lang, "home.ex1") }));
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    expect(state().input?.pharmacyCanton).toBe("ZH");
    expect(state().input?.requestedVaccines).toEqual(["influenza", "zoster"]);
    expect(state().pending).toBe(null);
    expect(getFollowUpQuestions(state().input ?? newPatientInput()).map((q) => q.field)).toEqual(["immunodeficiency", "hasVaccinationRecord", "pregnant"]);
    const immunoGroup = screen.getAllByRole("group").find((element) => element.getAttribute("aria-labelledby") === "followup-fu.immunodeficiency");
    if (!immunoGroup) throw new Error("Missing engine-provided question");
    fireEvent.click(within(immunoGroup).getByRole("button", { name: translate(lang, "answer.unknown") }));
    await waitFor(() => expect(state().input?.situations.immunodeficiency).toBe("unknown"));
    fireEvent.click(screen.getByRole("button", { name: lang === "de" ? "FR" : "DE" }));
    const switched = lang === "de" ? "fr" : "de";
    expect(state().input?.ageYears).toBe(55);
    expect(state().input?.requestedVaccines).toEqual(["influenza", "zoster"]);
    expect(state().input?.situations.immunodeficiency).toBe("unknown");
    fireEvent.click(screen.getByRole("button", { name: translate(switched, "consult.showResult") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/result"));
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(state().result?.input.ageYears).toBe(55);
    expect(state().result?.input.situations.immunodeficiency).toBe("unknown");
    expect(state().result?.knowledgeVersion).not.toMatch(/mock/); // all eight vaccines on the engine since T19
    expect(screen.getAllByRole("article")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: translate(switched, "result.otherVaccines", { count: 6 }) }));
    expect(screen.getAllByRole("article")).toHaveLength(state().result?.verdicts.length ?? 0);
    expect(router.state.location.searchStr).toBe("");
    expect(router.state.location.hash).toBe("");
    expect(Object.keys(localStorage).sort()).toEqual(["vn.lang", "vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
  });

  it("disables evaluation without canton and rejects ages outside 0–120", async () => {
    await openApp(operations, "/consultation");
    const age = screen.getByRole("spinbutton", { name: translate("de", "consult.age") });
    const result = screen.getByRole("button", { name: translate("de", "consult.showResult") });
    fireEvent.change(age, { target: { value: "55" } });
    expect(result).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "ZH" }));
    await waitFor(() => expect(result).toBeEnabled());
    fireEvent.change(age, { target: { value: "121" } });
    expect(result).toBeDisabled();
    expect(state().input?.ageYears).toBe(null);
    fireEvent.change(age, { target: { value: "0" } });
    expect(result).toBeEnabled();
    expect(state().input?.ageYears).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: translate("de", "consult.decreaseAge") }));
    expect(state().input?.ageYears).toBe(0);
  });

  it("does not prefill a refused question and restores manual entry", async () => {
    const refusal = await parseQuestion("55 ans, canton ZH, marque du vaccin grippe", "fr");
    expect(refusal.refusal).not.toBe(null);
    await openApp({ ...operations, parseQuestion: () => Promise.resolve(refusal) });
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await screen.findByRole("alert");
    expect(state().input?.ageYears).toBe(null);
    expect(state().input?.requestedVaccines).toEqual([]);
    expect(screen.getByRole("button", { name: translate("de", "consult.showResult") })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "consult.fillManually") }));
    expect(screen.queryByRole("alert")).toBe(null);
    fireEvent.change(screen.getByRole("spinbutton", { name: translate("de", "consult.age") }), { target: { value: "55" } });
    expect(state().input?.ageYears).toBe(55);
  });

  it("retries a failed parse once without partial fields", async () => {
    const success = await parseQuestion(translate("de", "home.ex1"), "de");
    const failed: ParsedQuestion = { ...success, status: "timeout" };
    const parse = vi.fn().mockResolvedValueOnce(failed).mockResolvedValueOnce(success);
    await openApp({ ...operations, parseQuestion: parse });
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await screen.findByRole("alert");
    expect(state().input?.ageYears).toBe(null);
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.retry") }));
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    expect(parse).toHaveBeenCalledTimes(2);
    expect(state().pending).toBe(null);
  });

  it("removes understood age and vaccine chips from input", async () => {
    await openApp();
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.remove", { label: translate("de", "vaccine.zoster") }) }));
    expect(state().input?.requestedVaccines).toEqual(["influenza"]);
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.remove", { label: "55 Jahre" }) }));
    expect(state().input?.ageYears).toBe(null);
    expect(screen.getByRole("button", { name: translate("de", "consult.showResult") })).toBeDisabled();
  });

  it("lets an answered question reopen and updates it through applyAnswer", async () => {
    const apply = vi.fn(applyAnswer);
    await openApp({ ...operations, applyAnswer: apply });
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    const immunoGroup = screen.getAllByRole("group").find((element) => element.getAttribute("aria-labelledby") === "followup-fu.immunodeficiency");
    if (!immunoGroup) throw new Error("No immunodeficiency question");
    fireEvent.click(within(immunoGroup).getByRole("button", { name: translate("de", "answer.no") }));
    expect(state().input?.situations.immunodeficiency).toBe("no");
    fireEvent.click(screen.getByRole("button", { name: /Bearbeiten/ }));
    const group = screen.getAllByRole("group").find((element) => element.getAttribute("aria-labelledby") === "followup-fu.immunodeficiency");
    if (!group) throw new Error("Question did not reopen");
    fireEvent.click(within(group).getByRole("button", { name: translate("de", "answer.yes") }));
    expect(state().input?.situations.immunodeficiency).toBe("yes");
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("keeps a birth date in memory without computing age in the UI", async () => {
    await openApp(operations, "/consultation");
    fireEvent.click(screen.getByRole("button", { name: translate("de", "consult.useDob") }));
    fireEvent.change(screen.getByLabelText(translate("de", "consult.dob")), { target: { value: "05.12.1971" } });
    expect(state().input?.birthDate).toBe("1971-12-05");
    expect(state().input?.ageYears).toBe(null);
    fireEvent.click(screen.getByRole("button", { name: "FR" }));
    expect(state().input?.birthDate).toBe("1971-12-05");
    expect(screen.getByLabelText(translate("fr", "consult.dob"))).toHaveValue("05.12.1971");
    expect(Object.keys(localStorage)).toEqual(["vn.lang"]);
  });

  it("does not reparse or enable result while a pending parse changes UI language", async () => {
    const success = await parseQuestion(translate("de", "home.ex1"), "de");
    let resolve: ((value: ParsedQuestion) => void) | undefined;
    const parse = vi.fn(() => new Promise<ParsedQuestion>((done) => { resolve = done; }));
    await openApp({ ...operations, parseQuestion: parse });
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await waitFor(() => expect(parse).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: translate("de", "consult.showResult") })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "FR" }));
    if (!resolve) throw new Error("Parser did not start");
    resolve(success);
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    expect(parse).toHaveBeenCalledTimes(1);
    expect(state().pending).toBe(null);
    expect(screen.getByRole("button", { name: translate("fr", "consult.showResult") })).toBeEnabled();
  });

  it("leaves the result empty if evaluation fails", async () => {
    const router = await openApp({ ...operations, evaluateConsultation: () => { throw new Error("Unavailable"); } });
    fireEvent.click(screen.getByRole("link", { name: translate("de", "home.ex1") }));
    await waitFor(() => expect(state().input?.ageYears).toBe(55));
    fireEvent.click(screen.getByRole("button", { name: translate("de", "consult.showResult") }));
    expect(state().result).toBe(null);
    expect(router.state.location.pathname).toBe("/consultation");
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});