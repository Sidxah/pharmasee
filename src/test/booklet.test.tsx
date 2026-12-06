import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import { BookletWorkspace, bookletOperations } from "@/components/booklet/BookletWorkspace";
import { confirmHighConfidence, isOther, orderedEntries, pendingEntries, updateEntry } from "@/components/booklet/review";
import { Button } from "@/components/ui/button";
import { ResultPage } from "@/routes/result";
import { translate } from "@/i18n/ui";
import * as facade from "@/lib/engine";
import type { BookletReview, ConsultationResult, PatientInput } from "@/lib/contracts";
import { mockDemoBooklets } from "@/mocks/booklets";

function demo(id = "B1") { const review = mockDemoBooklets().find((review) => review.reading.bookletId === id); if (!review) throw new Error("Missing demo"); return review; }
function ambiguous(review = demo()) { const entry = review.entries.find((entry) => entry.line.dateRaw === "19/11.16"); if (!entry) throw new Error("Missing ambiguous row"); return entry; }
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:booklet-test"), revokeObjectURL: vi.fn() })); Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() }); });
afterEach(() => { vi.useRealTimers(); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// The app offers no demo booklet (#7 amendment a); this older screen still lists the fictional test transcriptions.
const withDemos = { ...bookletOperations, getDemoBooklets: mockDemoBooklets };
async function openBooklet(operations = withDemos) {
  function Shell() {
    const state = useAppState();
    return <><Button onClick={() => state.setLang("fr")}>FR</Button><Button onClick={() => state.setPharmacyCanton("NE")}>NE</Button><output aria-label="booklet-state">{JSON.stringify({ review: state.bookletReview, input: state.patientInput, result: state.result })}</output><Outlet /></>;
  }
  const root = createRootRoute({ component: Shell });
  const booklet = createRoute({ getParentRoute: () => root, path: "/booklet", component: () => <BookletWorkspace operations={operations} /> });
  const result = createRoute({ getParentRoute: () => root, path: "/result", component: ResultPage });
  const consultation = createRoute({ getParentRoute: () => root, path: "/consultation", component: () => <h1>Consultation</h1> });
  const explain = createRoute({ getParentRoute: () => root, path: "/explain", component: () => <h1>Patient</h1> });
  const router = createRouter({ routeTree: root.addChildren([booklet, result, consultation, explain]), history: createMemoryHistory({ initialEntries: ["/booklet"] }) });
  render(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("heading", { name: translate("de", "booklet.title") });
  return router;
}
function stored(): { review: BookletReview | null; input: PatientInput | null; result: ConsultationResult | null } { return JSON.parse(screen.getByLabelText("booklet-state").textContent ?? "{}"); }
function choose(id = "B1") { fireEvent.click(screen.getByRole("button", { name: new RegExp(`Demo-Ausweis ${id}`) })); }
function upload() { fireEvent.change(screen.getByLabelText(translate("de", "booklet.upload")), { target: { files: [new File(["fictional"], "test.png", { type: "image/png" })] } }); }

describe("Booklet review rules", () => {
  it("puts the low-confidence 19/11.16 row first and blocks pending engine-flagged rows", () => {
    const review = demo();
    expect(orderedEntries(review.entries)[0]?.line.dateRaw).toBe("19/11.16");
    expect(orderedEntries(review.entries)[0]?.line.confidence.overall).toBe("low");
    expect(pendingEntries(review).map((entry) => entry.line.id)).toContain("B1-12");
    expect(ambiguous(review).dateAlternatives).toEqual(["2016-01-19", "2016-11-19"]);
  });
  it.each(["2016-01-19", "2016-11-19"])("preserves immutable pharmacist correction %s and delegates a TBE booster-due result", (date) => {
    const original = demo();
    const entry = ambiguous(original);
    const review = updateEntry(confirmHighConfidence(original), entry.line.id, { confirmation: "corrected", correction: { dateIso: date, vaccine: entry.vaccine, antigens: [...entry.antigens] } });
    expect(entry.confirmation).toBe("pending");
    expect(entry.correction).toBeNull();
    expect(review.entries.find((item) => item.line.id === entry.line.id)?.correction?.dateIso).toBe(date);
    const result = facade.evaluateBooklet(review, { ...facade.newPatientInput(), birthDate: review.birthDate, pharmacyCanton: "ZH", fromBookletId: "B1" });
    expect(result.verdicts.find((verdict) => verdict.vaccine === "tbe")?.status).toBe("booster_due");
  });
  it("bulk confirms only high-confidence pending rows and keeps ambiguous rows pending", () => {
    const original = demo();
    const review = confirmHighConfidence(original);
    expect(review.entries.filter((entry) => entry.line.confidence.overall === "high").every((entry) => entry.confirmation === "confirmed")).toBe(true);
    expect(ambiguous(review).confirmation).toBe("pending");
    expect(original.entries.every((entry) => entry.confirmation === "pending")).toBe(true);
  });
  it("bulk confirm never confirms a high-confidence row that needs the pharmacist", () => {
    const original = demo();
    const flagged = { ...original.entries[0]!, needsPharmacistConfirmation: true, line: { ...original.entries[0]!.line, confidence: { ...original.entries[0]!.line.confidence, overall: "high" as const } } };
    const review = confirmHighConfidence({ ...original, entries: [flagged, ...original.entries.slice(1)] });
    expect(review.entries[0]?.confirmation).toBe("pending");
  });
  it("lists known non-target antigens separately but does not hide unresolved unknown entries", () => {
    const entry = ambiguous();
    expect(isOther({ ...entry, vaccine: null, antigens: ["measles", "mumps", "rubella"] })).toBe(true);
    expect(isOther({ ...entry, vaccine: null, antigens: [] })).toBe(false);
    expect(isOther({ ...entry, vaccine: null, antigens: ["other"] })).toBe(false);
  });
  it("marks unreadable data without inventing an interpretation", () => {
    const review = demo();
    const next = updateEntry(review, "B1-12", { confirmation: "unreadable", correction: null });
    expect(pendingEntries(next).some((entry) => entry.line.id === "B1-12")).toBe(false);
    expect(ambiguous(next).dateIso).toBeNull();
  });
});

describe("Booklet interactions", () => {
  it("reviews B1, corrects its ambiguous date, computes via the facade and reads the result back privately", async () => {
    const evaluateBooklet = vi.fn(facade.evaluateBooklet);
    const router = await openBooklet({ ...withDemos, evaluateBooklet });
    choose();
    const compute = screen.getByRole("button", { name: translate("de", "booklet.compute") });
    expect(compute).toBeDisabled();
    const row = screen.getByRole("row", { name: "B1-12" });
    fireEvent.click(within(row).getByRole("button", { name: translate("de", "booklet.correct") }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "19.11.2016" }));
    fireEvent.click(within(dialog).getByRole("button", { name: translate("de", "common.apply") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(stored().review?.entries.find((entry) => entry.line.id === "B1-12")?.correction).toEqual({ dateIso: "2016-11-19", vaccine: "tbe", antigens: ["tbe"] });
    for (const entry of stored().review?.entries ?? []) if (entry.needsPharmacistConfirmation && entry.confirmation === "pending") {
      const entryRow = screen.getByRole("row", { name: entry.line.id });
      fireEvent.click(within(entryRow).getByRole("button", { name: translate("de", "booklet.confirm") }));
    }
    fireEvent.click(screen.getByRole("button", { name: "FR" }));
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "booklet.compute") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/result"));
    expect(evaluateBooklet).toHaveBeenCalledTimes(1);
    expect(evaluateBooklet.mock.calls[0]?.[1]).toEqual({ ...facade.newPatientInput(), birthDate: "1992-03-14", pharmacyCanton: "ZH", fromBookletId: "B1" });
    expect(stored().result?.verdicts.find((verdict) => verdict.vaccine === "tbe")?.status).toBe("booster_due");
    expect(stored().input?.fromBookletId).toBe("B1");
    expect(screen.getAllByRole("article")).toHaveLength(8);
    expect(stored().input?.ageYears).toBeNull();
    expect(stored().input?.birthDate).toBe("1992-03-14");
    const tbeCard = screen.getByRole("article", { name: translate("fr", "vaccine.tbe") });
    expect(tbeCard).toBeVisible();
    expect(within(tbeCard).getByText(translate("fr", "status.booster_due"))).toBeVisible();
    const question = stored().result?.followUps[0];
    if (!question) throw new Error("Missing B1 follow-up");
    const applyAnswer = vi.spyOn(facade, "applyAnswer");
    const reevaluate = vi.spyOn(facade, "evaluateBooklet");
    const previousInput = stored().input;
    if (!previousInput) throw new Error("Missing B1 input");
    const block = screen.getByRole("region", { name: translate("fr", "result.openQuestions") });
    const no = within(block).getAllByRole("button", { name: translate("fr", "answer.no") })[0];
    if (!no) throw new Error("Missing answer");
    fireEvent.click(no);
    expect(applyAnswer).toHaveBeenCalledWith(expect.anything(), question, "no");
    expect(reevaluate).toHaveBeenCalledTimes(1);
    expect(reevaluate.mock.calls[0]?.[0].entries.find((entry) => entry.line.id === "B1-12")?.correction?.dateIso).toBe("2016-11-19");
    expect(stored().input).toEqual(facade.evaluateBooklet(reevaluate.mock.calls[0]?.[0] ?? demo(), facade.applyAnswer(previousInput, question, "no")).input);
    expect(stored().result?.verdicts.find((verdict) => verdict.vaccine === "tbe")?.status).toBe("booster_due");
    expect(router.state.location.searchStr).toBe("");
    expect(Object.keys(localStorage)).toEqual(["vn.lang", "vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
  });
  it("uses the pharmacy canton in preference to the inferred canton", async () => {
    const evaluateBooklet = vi.fn(facade.evaluateBooklet);
    await openBooklet({ ...withDemos, evaluateBooklet });
    fireEvent.click(screen.getByRole("button", { name: "NE" }));
    choose();
    const review = stored().review;
    if (!review) throw new Error("Missing stored review");
    for (const entry of pendingEntries(review)) {
      const row = screen.getByRole("row", { name: entry.line.id });
      fireEvent.click(within(row).getByRole("button", { name: entry.dateAlternatives.length > 0 ? "Bestätigen 19.01.2016" : "Bestätigen" }));
    }
    fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.compute") }));
    expect(evaluateBooklet.mock.calls[0]?.[1].pharmacyCanton).toBe("NE");
  });
  it("cancels a reading, ignores a late response and revokes thumbnail URLs on unmount", async () => {
    let finish: ((review: BookletReview) => void) | undefined;
    const readBooklet = vi.fn(() => new Promise<BookletReview>((resolve) => { finish = resolve; }));
    await openBooklet({ ...withDemos, readBooklet });
    upload();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.read") }));
    expect(readBooklet.mock.calls[0]).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.cancel") }));
    await act(async () => finish?.(demo()));
    expect(stored().review).toBeNull();
    cleanup();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:booklet-test");
  });
  it.each(["timeout", "error"] as const)("offers retry and a consultation exit after %s", async (status) => {
    const failed = demo(); failed.reading.status = status;
    const readBooklet = vi.fn().mockResolvedValueOnce(failed).mockResolvedValueOnce(demo());
    await openBooklet({ ...withDemos, readBooklet });
    upload(); fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.read") }));
    await screen.findByRole("alert");
    expect(stored().review).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.retry") }));
    await screen.findByRole("row", { name: "B1-12" });
    expect(readBooklet).toHaveBeenCalledTimes(2);
  });
  it("proceeds with a partial reading and preserves missing versus empty sections", async () => {
    const partial = demo("B2"); partial.reading.status = "partial";
    await openBooklet({ ...withDemos, readBooklet: vi.fn().mockResolvedValue(partial) });
    upload(); fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.read") }));
    await screen.findByRole("alert");
    expect(stored().review?.reading.status).toBe("partial");
    expect(stored().review?.reading.sectionsNotPhotographed).toEqual(["mmr", "tbe"]);
    expect(stored().review?.reading.sectionsEmpty).toEqual([]);
  });
  it("times out after 30 seconds and cannot accept the timed-out response", async () => {
    let finish: ((review: BookletReview) => void) | undefined;
    await openBooklet({ ...withDemos, readBooklet: () => new Promise<BookletReview>((resolve) => { finish = resolve; }) });
    upload();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.read") }));
    await act(async () => { await vi.advanceTimersByTimeAsync(29_999); });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await act(async () => finish?.(demo()));
    expect(stored().review).toBeNull();
  });
  it("continues to consultation after a rejected reading without carrying booklet data", async () => {
    const router = await openBooklet({ ...withDemos, readBooklet: () => Promise.reject(new Error("reader unavailable")) });
    upload(); fireEvent.click(screen.getByRole("button", { name: translate("de", "booklet.read") }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("link", { name: translate("de", "booklet.consultationOnly") }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/consultation"));
    expect(stored()).toEqual({ review: null, input: null, result: null });
    expect(router.state.location.searchStr).toBe("");
  });
  it("saves unreadable review from the dialog and removes that pending blocker", async () => {
    await openBooklet(); choose();
    fireEvent.click(within(screen.getByRole("row", { name: "B1-12" })).getByRole("button", { name: translate("de", "booklet.correct") }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: translate("de", "booklet.unreadable") }));
    fireEvent.click(within(dialog).getByRole("button", { name: translate("de", "common.apply") }));
    const entry = stored().review?.entries.find((entry) => entry.line.id === "B1-12");
    expect(entry?.confirmation).toBe("unreadable");
    expect(entry?.correction).toBeNull();
    const review = stored().review;
    if (!review) throw new Error("Missing review");
    expect(pendingEntries(review).map((entry) => entry.line.id)).not.toContain("B1-12");
  });
});