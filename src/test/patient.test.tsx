import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import { LanguagePageTitle } from "@/components/app/LanguagePageTitle";
import { PatientWorkspace } from "@/components/patient/PatientWorkspace";
import { PublicVaccineInfo } from "@/components/patient/PublicVaccineInfo";
import { PublicSheet } from "@/components/patient/PublicSheet";
import { buildSheet, sheetUrl, sheetVaccines } from "@/components/patient/sheetModel";
import { PatientExplainerSection, type ReadAloud } from "@/components/patient/PatientExplainerSection";
import { patientLanguage, patientQrUrl } from "@/components/patient/presentation";
import { Toaster } from "@/components/ui/sonner";
import { ResultPage } from "@/routes/result";
import { translate } from "@/i18n/ui";
import { evaluateConsultation, getPatientExplainers, newPatientInput, render as renderRef } from "@/lib/engine";
import type { HistoryEntry, MandatoryLang, VaccineId } from "@/lib/contracts";

const vaccines: VaccineId[] = ["influenza", "dtp_booster", "zoster"];
// One recorded zoster dose (fictional): since T14 the engine computes the dose-2 date shown on the sheet.
const zosterDose: HistoryEntry = { id: "H-ZOS-1", antigens: ["zoster"], vaccine: "zoster", productClass: "adjuvanted_subunit_zoster", date: "2026-10-15", datePrecision: "day", dateAlternatives: [], doseNumber: 1, source: "booklet", bookletLineId: null, confirmedByPharmacist: true, documented: true };
const input = () => ({ ...newPatientInput(), ageYears: 67, pharmacyCanton: "NE" as const, requestedVaccines: vaccines, hasVaccinationRecord: "yes" as const, history: [zosterDose] });

/** `read: null` mounts the page with its own read-aloud (the real facade call); a spy replaces it otherwise. */
async function openPatient(selected: VaccineId[] = vaccines, read: Mock<ReadAloud> | null = vi.fn<ReadAloud>(), lang: MandatoryLang = "fr") {
  function Shell() {
    const state = useAppState();
    useEffect(() => {
      state.setLang(lang); state.setPharmacyCanton("NE"); state.setPatientInput(input());
      state.setResult(evaluateConsultation(input())); state.setSelectedVaccines(selected);
    }, []);
    return <><LanguagePageTitle /><output aria-label="app-language">{state.lang}</output><Outlet /><Toaster /></>;
  }
  const root = createRootRoute({ component: Shell });
  const explain = createRoute({ getParentRoute: () => root, path: "/explain", component: () => (read ? <PatientWorkspace onReadAloud={read} /> : <PatientWorkspace />) });
  const result = createRoute({ getParentRoute: () => root, path: "/result", component: ResultPage });
  const info = createRoute({ getParentRoute: () => root, path: "/info/$vaccineId", component: () => <PublicVaccineInfo id="zoster" lang="fr" onLanguageChange={() => {}} /> });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <h1>Home</h1> });
  const sheet = createRoute({ getParentRoute: () => root, path: "/sheet/$vaccineIds", component: () => <PublicSheet ids="zoster-influenza" lang="fr" onLanguageChange={() => {}} /> });
  const router = createRouter({ routeTree: root.addChildren([home, explain, result, info, sheet]), history: createMemoryHistory({ initialEntries: ["/explain"] }) });
  render(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("link", { name: translate(lang, "patient.back") });
  return { router, read };
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Patient presentation and privacy", () => {
  it("keeps NE age-67 selected vaccines and all reviewed texts unchanged in both languages", async () => {
    await openPatient();
    const explainers = getPatientExplainers(vaccines);
    expect(explainers.map((item) => item.vaccine)).toEqual(vaccines);
    for (const item of explainers) {
      const section = screen.getByRole("region", { name: translate("fr", `vaccine.${item.vaccine}`) });
      expect(within(section).getAllByText(item.protectsAgainst.fr, { exact: true }).length).toBeGreaterThan(0);
      expect(within(section).getAllByText(item.whyRecommended.fr, { exact: true }).length).toBeGreaterThan(0);
      if (item.nextStep) expect(within(section).getAllByText(item.nextStep.fr, { exact: true }).length).toBeGreaterThan(0);
    }
    fireEvent.click(screen.getByRole("button", { name: /^DE$/ }));
    for (const item of explainers) {
      const section = screen.getByRole("region", { name: translate("de", `vaccine.${item.vaccine}`) });
      expect(within(section).getAllByText(item.protectsAgainst.de, { exact: true }).length).toBeGreaterThan(0);
    }
    expect(screen.getByLabelText("app-language")).toHaveTextContent("fr");
    expect(localStorage.getItem("vn.lang")).toBe("fr");
    expect(sessionStorage.length).toBe(0);
    expect(Object.keys(localStorage).sort()).toEqual(["vn.lang", "vn.pharmacyCanton"]);
    await waitFor(() => expect(document.title).toBe(`${translate("de", "page.explain")} | PharmaSee`));
  });

  it("the QR code encodes only vaccine ids and the language, never patient facts", async () => {
    const { router } = await openPatient();
    const url = sheetUrl(window.location.origin, vaccines, "fr");
    expect(new URL(url).pathname + new URL(url).search).toBe("/sheet/influenza-dtp_booster-zoster?lang=fr");
    expect(sheetUrl("https://example.org/private?age=67&name=secret#history", ["zoster"], "de")).toBe("https://example.org/sheet/zoster?lang=de");
    const shown = sheetUrl(window.location.origin, getPatientExplainers(vaccines).map((item) => item.vaccine), "fr");
    expect(await screen.findByRole("link", { name: shown })).toHaveAttribute("href", shown);
    expect(document.querySelector("aside svg")).not.toBeNull();
    expect(router.state.location.searchStr).toBe("");
    // The per-vaccine public page keeps its own address rule.
    expect(patientQrUrl("https://example.org/private?age=67&name=secret#history", "zoster", "fr")).toBe("https://example.org/info/zoster?lang=fr");
    expect(sheetVaccines("zoster-not_a_vaccine-influenza-67-NE")).toEqual(["influenza", "zoster"]);
  });

  it("read-aloud asks for vaccine ids and a language only, never a text", async () => {
    const { read } = await openPatient();
    const sheet = buildSheet(getPatientExplainers(vaccines), evaluateConsultation(input()), "fr", renderRef);
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "patient.readAloud") }));
    expect(read).toHaveBeenCalledOnce();
    expect(read?.mock.calls[0]).toEqual([sheet.sections.map((section) => section.vaccine), "fr"]);
  });

  it("read-aloud posts only vaccine ids and the language, plays the audio, and a second press stops it", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Blob([new Uint8Array([1, 2, 3])]), { status: 200, headers: { "content-type": "audio/mpeg" } }));
    const play = vi.spyOn(window.HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const revokeUrl = vi.fn();
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:read-aloud"), revokeObjectURL: revokeUrl });
    await openPatient(vaccines, null);
    const sheet = buildSheet(getPatientExplainers(vaccines), evaluateConsultation(input()), "fr", renderRef);
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "patient.readAloud") }));
    const stop = await screen.findByRole("button", { name: translate("fr", "patient.voiceStop") });
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/api/tts");
    expect(JSON.parse(String(init?.body))).toEqual({ vaccines: sheet.sections.map((section) => section.vaccine), lang: "fr" });
    expect(play).toHaveBeenCalledOnce();
    fireEvent.click(stop);
    await screen.findByRole("button", { name: translate("fr", "patient.readAloud") });
    expect(pause).toHaveBeenCalled();
    expect(revokeUrl).toHaveBeenCalledWith("blob:read-aloud");
    expect(fetchSpy).toHaveBeenCalledOnce();
    fetchSpy.mockRestore(); play.mockRestore(); pause.mockRestore();
  });

  it("read-aloud says plainly when the audio is not available, and the sheet stays", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: "no_key" }, { status: 503 }));
    await openPatient(vaccines, null);
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "patient.readAloud") }));
    await screen.findByText(translate("fr", "patient.voiceUnavailable"));
    expect(screen.getByRole("button", { name: translate("fr", "patient.readAloud") })).toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it("uses only the facade next-dose date and calls native printing", async () => {
    await openPatient();
    const result = evaluateConsultation(input());
    const date = result.verdicts.find((verdict) => verdict.vaccine === "zoster")?.nextDoseDate;
    if (!date) throw new Error("Missing facade date");
    const section = screen.getByRole("region", { name: translate("fr", "vaccine.zoster") });
    expect(section.querySelector("time[datetime]")).toHaveAttribute("datetime", date);
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "patient.print") }));
    expect(print).toHaveBeenCalledOnce();
  });

  it("returns to the pharmacist view when nothing is selected", async () => {
    const { router } = await openPatient([]);
    expect(document.querySelector("aside svg")).toBeNull();
    expect(screen.queryByRole("button", { name: translate("fr", "patient.readAloud") })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: translate("fr", "patient.back") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("public explanations never show next-dose dates even with patient memory present", async () => {
    const { router } = await openPatient();
    await act(async () => { await router.navigate({ to: "/info/$vaccineId", params: { vaccineId: "zoster" }, search: { lang: "fr" } }); });
    expect(document.querySelector("time[datetime]")).toBeNull();
    expect(screen.queryByText("Neuchâtel")).not.toBeInTheDocument();
    const item = getPatientExplainers(["zoster"])[0];
    if (!item) throw new Error("Missing facade explainer");
    expect(screen.getAllByText(item.protectsAgainst.fr, { exact: true }).length).toBeGreaterThan(0);
  });

  it("invalid public vaccine and language use neutral defaults", () => {
    expect(patientLanguage("fr")).toBe("fr");
    expect(patientLanguage("de")).toBe("de");
    expect(patientLanguage("en")).toBe("de");
    expect(patientLanguage(undefined)).toBe("de");
    render(<AppStateProvider><PublicVaccineInfo id="not-a-vaccine" lang="de" onLanguageChange={() => {}} /></AppStateProvider>);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("returns to the pharmacist view without changing the pharmacist's language", async () => {
    const { router } = await openPatient();
    await screen.findByRole("region", { name: translate("fr", "vaccine.zoster") });
    fireEvent.click(screen.getByRole("button", { name: /^DE$/ }));
    fireEvent.click(await screen.findByRole("link", { name: translate("de", "patient.back") }));
    await screen.findByRole("heading", { level: 1, name: "Home" });
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.location.searchStr).toBe("");
    expect(localStorage.getItem("vn.lang")).toBe("fr");
    expect(screen.getByLabelText("app-language")).toHaveTextContent("fr");
  });

  it.each(["fr", "de"] as const)("builds the sheet only from facade texts; the anonymous sheet has nothing personal (%s)", (lang) => {
    const items = getPatientExplainers(vaccines);
    const result = evaluateConsultation(input());
    const personal = buildSheet(items, result, lang, renderRef);
    const anonymous = buildSheet(items, null, lang, renderRef);
    expect(personal.sections.map((section) => section.vaccine)).toEqual(items.map((item) => item.vaccine));
    for (const [i, item] of items.entries()) {
      const verdict = result.verdicts.find((entry) => entry.vaccine === item.vaccine)!;
      const section = personal.sections[i]!;
      expect(section.blocks.find((block) => block.key === "protects")?.text).toBe(item.protectsAgainst[lang]);
      expect(section.blocks.find((block) => block.key === "why")?.text).toBe(item.whyRecommended[lang]);
      expect(section.blocks.find((block) => block.key === "next")?.text).toBe(item.nextStep?.[lang]);
      expect(section.blocks.find((block) => block.key === "sideEffects")?.text).toBe(item.sideEffects?.[lang] ?? translate(lang, "patient.sideEffectsAsk"));
      expect(section.forYou).toBe(renderRef(verdict.reasons[0]!, lang));
      expect(section.nextDoseDate).toBe(verdict.nextDoseDate);
      expect(section.draft).toBe(item.status === "draft");
      // Anonymous sheet (QR code): same explainer texts, no personal line, no date.
      expect(anonymous.sections[i]).toEqual({ ...section, forYou: null, nextDoseDate: null });
    }
    expect(personal.personal).toBe(true);
    expect(anonymous).toMatchObject({ personal: false, evaluatedOn: null });
    for (const verdict of result.verdicts) {
      if (verdict.nextDoseDate) expect(JSON.stringify(anonymous)).not.toContain(verdict.nextDoseDate);
      if (verdict.reasons[0]) expect(JSON.stringify(anonymous)).not.toContain(JSON.stringify(renderRef(verdict.reasons[0], lang)).slice(1, -1));
    }
    // Every character can be drawn by the PDF's standard fonts (Windows-1252), after the typographic mapping.
    const drawable = (text: string) => [...text.replace(/[\u202f\u2009\u200a]/g, "\u00a0").replace(/\u2011/g, "-").replace(/[≥≤]/g, "=")]
      .filter((char) => char.charCodeAt(0) > 0xff && !"€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ".includes(char));
    expect(drawable(JSON.stringify(personal))).toEqual([]);
  });

  it("the public sheet opened by the QR code shows explainer texts and no consultation data", async () => {
    const { router } = await openPatient();
    await act(async () => { await router.navigate({ to: "/sheet/$vaccineIds", params: { vaccineIds: "zoster-influenza" }, search: { lang: "fr" } }); });
    await waitFor(() => expect(document.querySelector("[data-sheet]")).not.toBeNull());
    const sections = Array.from(document.querySelectorAll("[data-sheet] section"));
    expect(sections.map((section) => section.getAttribute("aria-label"))).toEqual([translate("fr", "vaccine.influenza"), translate("fr", "vaccine.zoster")]);
    expect(document.querySelector("time[datetime]")).toBeNull();
    expect(document.querySelector("[data-for-you]")).toBeNull();
    expect(screen.queryByText(/Neuchâtel/)).not.toBeInTheDocument();
    const item = getPatientExplainers(["zoster"])[0]!;
    expect(screen.getAllByText(item.protectsAgainst.fr, { exact: true }).length).toBeGreaterThan(0);
  });

  it("side effects with supplied text are passed through, while null uses the pharmacist fallback", () => {
    const original = getPatientExplainers(["zoster"])[0];
    if (!original) throw new Error("Missing facade explainer");
    const effects = { de: "reviewed DE side effects", fr: "reviewed FR side effects" };
    const { rerender } = render(<AppStateProvider><PatientExplainerSection explainer={{ ...original, sideEffects: effects }} lang="fr" onReadAloud={() => {}} /></AppStateProvider>);
    expect(screen.getByText(effects.fr, { exact: true })).toBeVisible();
    rerender(<AppStateProvider><PatientExplainerSection explainer={{ ...original, sideEffects: null }} lang="fr" onReadAloud={() => {}} /></AppStateProvider>);
    expect(screen.queryByText(effects.fr)).not.toBeInTheDocument();
    expect(screen.getByText(translate("fr", "patient.sideEffectsAsk"))).toBeVisible();
  });
});