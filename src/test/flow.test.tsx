import { cleanup, fireEvent, render as mount, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState, type PatientIdentity } from "@/components/app/AppState";
import { coverageMeta, permissionMeta, statusMeta } from "@/components/verdict/meta";
import { formatDateCH } from "@/i18n/display";
import { translate } from "@/i18n/ui";
import * as facade from "@/lib/engine";
import type { BookletReview, CantonCode, Citation, ConsultationResult, MandatoryLang, PatientInput, VaccineId, VaccineVerdict } from "@/lib/contracts";
import { HomePage } from "@/routes/index";
import { mockDemoBooklets } from "@/mocks/booklets";

// The app has no demo booklet (#7 amendment a): a test "photographs" a file and the reader returns a fixture.
const reader = vi.hoisted(() => ({ next: null as BookletReview | null }));
vi.mock("@/lib/engine", async (original) => ({
  ...(await original<typeof import("@/lib/engine")>()),
  readBooklet: async () => {
    if (!reader.next) throw new Error("no booklet fixture");
    return reader.next;
  },
}));

/**
 * Proofs for the V3 flow (form first, then the answer). Every expected text is computed from the
 * facade for the input the screen produced; the only literals are dates written in CASE.md.
 */

interface Memory { input: PatientInput | null; result: ConsultationResult | null; review: BookletReview | null; identity: PatientIdentity; sheet: VaccineId[] }

function Shell() {
  const state = useAppState();
  return (
    <>
      <button type="button" onClick={() => state.setLang("de")}>to-de</button>
      <button type="button" onClick={() => state.setLang("fr")}>to-fr</button>
      <button type="button" onClick={() => state.setPharmacyCanton("ZH")}>to-zh</button>
      <button type="button" onClick={() => state.resetAll()}>reset</button>
      <output aria-label="memory">{JSON.stringify({ input: state.patientInput, result: state.result, review: state.bookletReview, identity: state.identity, sheet: state.selectedVaccines })}</output>
      <Outlet />
    </>
  );
}

/** Opens `/`. The form is shown only after "Fill in the form": `form: false` leaves the page on its two buttons. */
async function openHome(lang: MandatoryLang, canton: CantonCode | null, { form = true }: { form?: boolean } = {}) {
  localStorage.setItem("vn.lang", lang);
  if (canton) localStorage.setItem("vn.pharmacyCanton", canton);
  const root = createRootRoute({ component: Shell });
  const home = createRoute({ getParentRoute: () => root, path: "/", component: HomePage });
  const explain = createRoute({ getParentRoute: () => root, path: "/explain", component: () => <h1>Patient</h1> });
  const router = createRouter({ routeTree: root.addChildren([home, explain]), history: createMemoryHistory({ initialEntries: ["/"] }) });
  mount(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("heading", { level: 1, name: translate(lang, "v3.newPatient") });
  if (form) fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.fillForm") }));
  return router;
}

const memory = (): Memory => JSON.parse(screen.getByLabelText("memory").textContent ?? "{}");
const one = (selector: string, within_: ParentNode = document): HTMLElement => {
  const found = within_.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Not on screen: ${selector}`);
  return found;
};
const all = (selector: string, within_: ParentNode = document) => Array.from(within_.querySelectorAll<HTMLElement>(selector));
const text = (element: Element) => (element.textContent ?? "").replace(/ /g, " ");
const dates = (element: Element) => (text(element).match(/\d{2}\.\d{2}\.\d{4}/g) ?? []).sort();

/** Fills the form like a pharmacist: age, vaccines asked for, then every question the engine asks. */
async function fillForm(lang: MandatoryLang, age: number, vaccines: VaccineId[], answer: "yes" | "no" | "unknown" = "no") {
  fireEvent.change(screen.getByLabelText(translate(lang, "v3.age")), { target: { value: String(age) } });
  for (const vaccine of vaccines) fireEvent.click(screen.getByRole("button", { name: translate(lang, `v3.short.${vaccine}`) }));
  // Questions come in batches: answer until none is left unanswered (bounded).
  for (let round = 0; round < 12; round += 1) {
    const open = all("[data-question]").filter((row) => !row.querySelector('[aria-pressed="true"]') && row.querySelector("button"));
    if (open.length === 0) break;
    fireEvent.click(within(open[0]!).getByRole("button", { name: translate(lang, `answer.${answer}`) }));
  }
  fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.showAnswer") }));
  await waitFor(() => one("[data-answer]"));
}

/** Scans one photo; the reader returns the fictional transcription `id` of the test fixtures. */
async function openBooklet(lang: MandatoryLang, id: string) {
  reader.next = mockDemoBooklets().find((booklet) => booklet.reading.bookletId === id) ?? null;
  const input = document.querySelector<HTMLInputElement>(`input[type=file][aria-label="${translate(lang, "v3.scan")}"]`);
  if (!input) throw new Error("Not on screen: the scan input");
  fireEvent.change(input, { target: { files: [new File(["fictional"], "page.jpg", { type: "image/jpeg" })] } });
  await waitFor(() => one("[data-booklet-recap]"));
}

function confirmAll(lang: MandatoryLang) {
  for (let guard = 0; guard < 30; guard += 1) {
    const button = screen.queryAllByRole("button", { name: translate(lang, "booklet.confirm") })[0];
    if (!button) return;
    fireEvent.click(button);
  }
}

async function showStatus(lang: MandatoryLang) {
  fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.showStatus") }));
  await waitFor(() => one("[data-answer]"));
}

/** The passage the screen must show for a stored citation: the one the facade gives for the screen language. */
function expectSource(block: Element, stored: Citation, lang: MandatoryLang) {
  const { shown: citation, original } = facade.passageFor(stored, lang);
  const shown = text(block);
  expect(shown).toContain(`“${citation.quote}”`);
  expect(shown).toContain(citation.title);
  expect(shown).toContain(citation.version);
  expect(shown).toContain(citation.date ? formatDateCH(citation.date) : translate(lang, "v3.notStated"));
  // the stored passage stays one click away whenever another text is shown
  if (original) expect(shown).toContain(translate(lang, "citation.originalText", { lang: stored.quoteLang.toUpperCase() }));
}

function openSources(block: HTMLElement, lang: MandatoryLang) {
  for (const button of within(block).queryAllByRole("button")) {
    if (/\d/.test(button.textContent ?? "") && button.textContent === translate(lang, "v3.showSources", { n: Number((button.textContent ?? "").match(/\d+/)?.[0]) })) fireEvent.click(button);
  }
}

function expectVerdict(block: Element, verdict: VaccineVerdict, lang: MandatoryLang) {
  expect(one("[data-permission]", block).dataset["permission"]).toBe(verdict.permission);
  expect(text(one("[data-permission]", block))).toBe(translate(lang, permissionMeta[verdict.permission].key));
  expect(one("[data-coverage]", block).dataset["coverage"]).toBe(verdict.insuranceCoverage.status);
  expect(text(one("[data-coverage]", block))).toBe(translate(lang, coverageMeta[verdict.insuranceCoverage.status].key));
  const shown = text(block);
  for (const reason of verdict.reasons) expect(shown).toContain(facade.render(reason, lang));
  expect(shown).toContain(facade.render(verdict.insuranceCoverage.reason, lang));
  for (const item of verdict.doctorReasons) expect(shown).toContain(facade.render(item.reason, lang));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: () => {} });
});
afterEach(cleanup);

describe("V3 form, then the answer (questions of case 1)", () => {
  it.each(["fr", "de"] as const)("answers same day / due / where / covered from the facade (%s)", async (lang) => {
    await openHome(lang, "NE");
    await fillForm(lang, 55, ["influenza", "zoster"]);

    const { input } = memory();
    expect(input).toMatchObject({ ageYears: 55, pharmacyCanton: "NE", requestedVaccines: ["influenza", "zoster"], birthDate: null, fromBookletId: null });
    const expected = facade.evaluateConsultation(input!);

    // Same day?
    expect(expected.coadministration).not.toBeNull();
    const sameDay = one("[data-same-day]");
    expect(text(sameDay)).toContain(facade.render(expected.coadministration!.reason, lang));
    expectSource(sameDay, expected.coadministration!.citations[0]!, lang);

    // One block per vaccine asked for, and only those.
    const requested = expected.verdicts.filter((verdict) => verdict.requested);
    expect(all("[data-verdict]").map((block) => block.dataset["verdict"])).toEqual(requested.map((verdict) => verdict.vaccine));
    for (const verdict of requested) {
      const block = one(`[data-verdict="${verdict.vaccine}"]`);
      expect(one("[data-status]", block).dataset["status"]).toBe(verdict.status);
      expect(text(one("[data-status]", block))).toBe(translate(lang, statusMeta[verdict.status].key));
      expectVerdict(block, verdict, lang);
      // Proof A: quote, document, version and date of every source of the card.
      openSources(block, lang);
      for (const citation of verdict.citations) expectSource(block, citation, lang);
    }

    // The patient box shows what was entered.
    const profile = one("[data-profile]");
    expect(text(profile)).toContain(translate(lang, "v3.years", { n: 55 }));
    expect(text(profile)).toContain("(NE)");
    for (const warning of expected.generalWarnings) expect(text(one("[data-answer]"))).toContain(facade.render(warning, lang));
  });

  it("is not tied to one scenario: another age, vaccine and canton", async () => {
    await openHome("fr", "BE");
    await fillForm("fr", 78, ["rsv"]);
    const { input } = memory();
    expect(input).toMatchObject({ ageYears: 78, pharmacyCanton: "BE", requestedVaccines: ["rsv"] });
    const expected = facade.evaluateConsultation(input!);
    const verdict = expected.verdicts.find((item) => item.vaccine === "rsv")!;
    const block = one('[data-verdict="rsv"]');
    expect(all("[data-verdict]")).toHaveLength(1);
    expect(one("[data-status]", block).dataset["status"]).toBe(verdict.status);
    expectVerdict(block, verdict, "fr");
    // One vaccine: nothing to combine, so no "same day" block unless the facade returns one.
    expect(document.querySelector("[data-same-day]") !== null).toBe(expected.coadministration !== null);
  });

  it("lists every vaccine when none was asked for", async () => {
    await openHome("fr", "ZH");
    await fillForm("fr", 67, []);
    const expected = facade.evaluateConsultation(memory().input!);
    expect(all("[data-row]").map((row) => row.dataset["row"])).toEqual(expected.verdicts.map((verdict) => verdict.vaccine));
  });

  it("offers the patient sheet for the vaccines asked about, even while their status is still open", async () => {
    await openHome("fr", "ZH");
    await fillForm("fr", 55, ["influenza", "zoster"], "unknown");
    const result = memory().result!;
    expect(memory().sheet).toEqual(["influenza", "zoster"]);
    expect(screen.getByRole("link", { name: translate("fr", "result.explain") })).toBeTruthy();
    // The other vaccines enter the sheet only with a dose due or planned, as the facade says.
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "common.edit") }));
    for (const vaccine of ["influenza", "zoster"] as const) fireEvent.click(screen.getByRole("button", { name: translate("fr", `v3.short.${vaccine}`) }));
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.showAnswer") }));
    await waitFor(() => expect(memory().result!.input.requestedVaccines).toEqual([]));
    const dueOrPlanned = memory().result!.verdicts.filter((verdict) => ["due", "booster_due", "catch_up_needed", "not_yet_due"].includes(verdict.status)).map((verdict) => verdict.vaccine);
    expect(memory().sheet).toEqual(dueOrPlanned);
    expect(screen.queryByRole("link", { name: translate("fr", "result.explain") }) !== null).toBe(dueOrPlanned.length > 0);
    expect(result.input.requestedVaccines).toEqual(["influenza", "zoster"]);
  });

  it("keeps the optional identity on the screen only (not in the engine input, the URL or storage)", async () => {
    const router = await openHome("fr", "NE");
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.lastName")), { target: { value: "Zzyzxname" } });
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.firstName")), { target: { value: "Qqfirst" } });
    await fillForm("fr", 55, ["influenza"]);
    expect(text(one("[data-profile]"))).toContain("Qqfirst Zzyzxname");
    const { input, result } = memory();
    for (const secret of ["Zzyzxname", "Qqfirst"]) {
      expect(JSON.stringify(input)).not.toContain(secret);
      expect(JSON.stringify(result)).not.toContain(secret);
      expect(router.state.location.href).not.toContain(secret);
      expect(JSON.stringify({ ...localStorage })).not.toContain(secret);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(secret);
    }
    expect(Object.keys(localStorage).sort()).toEqual(["vn.lang", "vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
    expect(router.state.location.searchStr).toBe("");
  });

  it("asks about pregnancy while the sex is not entered or is 'female', and stops asking for a man", async () => {
    const router = await openHome("fr", "NE");
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.age")), { target: { value: "67" } });
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.short.influenza") }));
    await waitFor(() => one('[data-question="fu.pregnant"]'));
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.sexFemale") }));
    expect(all('[data-question="fu.pregnant"]')).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.sexMale") }));
    await waitFor(() => expect(all('[data-question="fu.pregnant"]')).toEqual([]));
    expect(text(one("[data-profile]"))).toContain(translate("fr", "v3.sexMale"));

    await fillForm("fr", 67, []);
    const { input, result, identity } = memory();
    expect(identity.sex).toBe("male");
    // Same data entry as answering "no" to the two questions; the sex itself is not in the engine input.
    expect(input?.situations).toMatchObject({ pregnant: "no", postpartum_lt_4_weeks: "no" });
    expect(input).not.toHaveProperty("sex");
    expect(result?.followUps.map((question) => question.field)).not.toContain("pregnant");
    expect(JSON.stringify(result)).not.toContain('"sex"');
    expect(Object.keys(localStorage).sort()).toEqual(["vn.lang", "vn.pharmacyCanton"]);
    expect(sessionStorage.length).toBe(0);
    expect(router.state.location.searchStr).toBe("");
  });

  it("keeps an answer the pharmacist gave to the pregnancy question when 'male' is pressed afterwards", async () => {
    await openHome("de", "NE");
    fireEvent.change(screen.getByLabelText(translate("de", "v3.age")), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: translate("de", "v3.short.influenza") }));
    const row = await waitFor(() => one('[data-question="fu.pregnant"]'));
    fireEvent.click(within(row).getByRole("button", { name: translate("de", "answer.yes") }));
    fireEvent.click(screen.getByRole("button", { name: translate("de", "v3.sexMale") }));
    await fillForm("de", 30, []);
    expect(memory().input?.situations).toMatchObject({ pregnant: "yes", postpartum_lt_4_weeks: "no" });
  });

  it("computes the age from a typed birth date: the engine's rule, shown in the form and in the patient box", async () => {
    await openHome("fr", "NE");
    const ageField = screen.getByLabelText(translate("fr", "v3.age"));
    fireEvent.change(ageField, { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.birthDate")), { target: { value: "02.08.1959" } });
    // The age shown is the facade's, for the reference day of the knowledge base; the typed age no longer counts.
    const age = facade.ageFromBirthDate("1959-08-02", facade.newPatientInput().referenceDate);
    expect(age).not.toBeNull();
    expect(ageField).toHaveValue(String(age));
    expect(ageField).toHaveAttribute("readonly");
    expect(text(one("[data-form]"))).toContain(translate("fr", "v3.ageFromBirth"));
    expect(text(one("[data-profile]"))).toContain(translate("fr", "v3.years", { n: age ?? -1 }));
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.short.influenza") }));
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.showAnswer") }));
    await waitFor(() => one("[data-answer]"));
    // The engine receives the birth date and computes the age itself.
    expect(memory().input).toMatchObject({ ageYears: null, birthDate: "1959-08-02" });
    expect(text(one("[data-profile]"))).toContain("02.08.1959");
    expect(text(one("[data-profile]"))).toContain(translate("fr", "v3.years", { n: age ?? -1 }));
  });

  it("a birth date after the reference day gives no age: the typed age is used, the date is marked invalid", async () => {
    await openHome("fr", "NE");
    const ageField = screen.getByLabelText(translate("fr", "v3.age"));
    fireEvent.change(ageField, { target: { value: "50" } });
    const birth = screen.getByLabelText(translate("fr", "v3.birthDate"));
    fireEvent.change(birth, { target: { value: "01.01.2999" } });
    expect(facade.ageFromBirthDate("2999-01-01", facade.newPatientInput().referenceDate)).toBeNull();
    expect(birth).toHaveAttribute("aria-invalid", "true");
    expect(ageField).toHaveValue("50");
    expect(ageField).not.toHaveAttribute("readonly");
  });

  it("blocks the answer until age (or birth date) and the pharmacy canton are known", async () => {
    await openHome("fr", null);
    const submit = screen.getByRole("button", { name: translate("fr", "v3.showAnswer") });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.age")), { target: { value: "55" } });
    expect(submit).toBeDisabled(); // no canton yet
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.age")), { target: { value: "abc" } });
    expect(submit).toBeDisabled();
    expect(document.querySelector("[data-answer]")).toBeNull();
  });

  it("returns to the form with the values kept, and New patient clears everything", async () => {
    await openHome("fr", "NE");
    await fillForm("fr", 55, ["influenza", "zoster"]);
    fireEvent.click(within(one("[data-profile]")).getByRole("button", { name: translate("fr", "common.edit") }));
    await waitFor(() => one("[data-form]"));
    expect(screen.getByLabelText(translate("fr", "v3.age"))).toHaveValue("55");
    expect(screen.getByRole("button", { name: translate("fr", "v3.short.zoster") })).toHaveAttribute("aria-pressed", "true");
    expect(all('[data-question] [aria-pressed="true"]').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "reset" }));
    // New patient: back to the two buttons, nothing kept.
    await waitFor(() => expect(screen.getByRole("button", { name: translate("fr", "v3.fillForm") })).toBeTruthy());
    expect(screen.queryByLabelText(translate("fr", "v3.age"))).toBeNull();
    expect(memory()).toMatchObject({ input: null, result: null, review: null, identity: { lastName: "", firstName: "", birthDate: "" } });
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.fillForm") }));
    expect(screen.getByLabelText(translate("fr", "v3.age"))).toHaveValue("");
    expect(all('[data-question]')).toEqual([]);
  });

  it.each(["fr", "de"] as const)("shows the form only after \"Fill in the form\", next to \"Scan the booklet\" (%s)", async (lang) => {
    await openHome(lang, "NE", { form: false });
    const scan = screen.getByRole("button", { name: translate(lang, "v3.scan") });
    const fill = screen.getByRole("button", { name: translate(lang, "v3.fillForm") });
    expect(scan.parentElement).toBe(fill.parentElement);
    expect(screen.queryByLabelText(translate(lang, "v3.age"))).toBeNull();
    expect(screen.queryByRole("button", { name: translate(lang, "v3.showAnswer") })).toBeNull();
    expect(memory().input).toBeNull();
    fireEvent.click(fill);
    expect(screen.getByLabelText(translate(lang, "v3.age"))).toHaveValue("");
    expect(screen.getByRole("button", { name: translate(lang, "v3.showAnswer") })).toBeDisabled();
    expect(screen.queryByRole("button", { name: translate(lang, "v3.fillForm") })).toBeNull();
    expect(screen.getByRole("button", { name: translate(lang, "v3.scan") })).toBeTruthy(); // scanning stays possible
  });

  it("offers no demo booklet: only a real photo is read (#7 amendment a), and shows no hint next to the buttons", async () => {
    await openHome("fr", "NE", { form: false });
    expect(facade.getDemoBooklets()).toEqual([]);
    expect(screen.queryByText(translate("fr", "v3.demo"))).toBeNull();
    expect(text(one("[data-form] [role=status]"))).toBe("");
  });

  it("a reading that failed shows the failure, never an empty booklet to compute from", async () => {
    await openHome("fr", "NE", { form: false });
    const b2 = mockDemoBooklets().find((booklet) => booklet.reading.bookletId === "B2")!;
    reader.next = { ...b2, entries: [], reading: { ...b2.reading, status: "error", lines: [] } };
    const input = document.querySelector<HTMLInputElement>(`input[type=file][aria-label="${translate("fr", "v3.scan")}"]`)!;
    fireEvent.change(input, { target: { files: [new File(["fictional"], "page.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByText(translate("fr", "booklet.failed"))).toBeTruthy());
    expect(memory().review).toBeNull();
    expect(document.querySelector("[data-booklet-recap]")).toBeNull();
  });

  it("booklet without a pharmacy canton: the answer to the canton question reaches the engine", async () => {
    await openHome("fr", null, { form: false });
    const b2 = mockDemoBooklets().find((booklet) => booklet.reading.bookletId === "B2")!;
    reader.next = { ...b2, reading: { ...b2.reading, cantonInferred: null } }; // the real reader infers no canton
    const input = document.querySelector<HTMLInputElement>(`input[type=file][aria-label="${translate("fr", "v3.scan")}"]`)!;
    fireEvent.change(input, { target: { files: [new File(["fictional"], "page.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => one('[data-question="fu.pharmacyCanton"] select'));
    const select = one('[data-question="fu.pharmacyCanton"] select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "NE" } });
    confirmAll("fr");
    await showStatus("fr");
    expect(memory().input).toMatchObject({ fromBookletId: "B2", pharmacyCanton: "NE" });
  });

  it("shows the patient box and the contents on the left as soon as a booklet is read", async () => {
    await openHome("fr", "NE", { form: false });
    await openBooklet("fr", "B2");
    const review = memory().review!;
    const box = one("[data-profile]");
    expect(text(box)).toContain(formatDateCH(review.birthDate));
    expect(text(box)).toContain(translate("fr", "v3.entries", { n: review.entries.length }));
    expect(within(box).queryByRole("button", { name: translate("fr", "common.edit") })).toBeNull();
    const contents = within(screen.getByRole("navigation", { name: translate("fr", "v3.contents") }));
    expect(contents.getByText(translate("fr", "v3.entriesTitle"))).toBeTruthy();
    expect(contents.queryByText(translate("fr", "v3.questions")) !== null).toBe(all("[data-question]").length > 0);
    expect(all("[data-recap]").map((row) => row.dataset["recap"])).toEqual(all("[data-question]").map((row) => row.dataset["question"]));
    // Still there on the answer, now with "Edit".
    confirmAll("fr");
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.showStatus") }));
    await waitFor(() => one("[data-answer]"));
    expect(within(one("[data-profile]")).getByRole("button", { name: translate("fr", "common.edit") })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: translate("fr", "v3.contents") })).toBeTruthy();
  });

  it.each(["fr", "de"] as const)("shows the patient recap and the questions recap on the left while the form is filled, before any answer (%s)", async (lang) => {
    await openHome(lang, "NE", { form: false });
    expect(document.querySelector("[data-side]")).toBeNull(); // nothing to recap on the two buttons
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.fillForm") }));
    fireEvent.change(screen.getByLabelText(translate(lang, "v3.lastName")), { target: { value: "Zzyzxname" } });
    fireEvent.change(screen.getByLabelText(translate(lang, "v3.age")), { target: { value: "55" } });
    for (const vaccine of ["influenza", "zoster"] as const) fireEvent.click(screen.getByRole("button", { name: translate(lang, `v3.short.${vaccine}`) }));
    expect(document.querySelector("[data-answer]")).toBeNull();
    const profile = one("[data-profile]");
    expect(text(profile)).toContain("Zzyzxname");
    expect(text(profile)).toContain(translate(lang, "v3.years", { n: 55 }));
    expect(text(profile)).toContain("(NE)");
    expect(text(profile)).toContain(translate(lang, "v3.short.zoster"));
    expect(within(profile).queryByRole("button", { name: translate(lang, "common.edit") })).toBeNull();

    // One recap line per question on the form, "not answered" until the pharmacist answers.
    const asked = all("[data-question]").map((row) => row.dataset["question"]);
    expect(asked.length).toBeGreaterThan(0);
    expect(all("[data-recap]").map((row) => row.dataset["recap"])).toEqual(asked);
    for (const row of all("[data-recap]")) expect(text(row)).toContain(translate(lang, "v3.notAnswered"));
    expect(text(one("[data-questions-recap]"))).toContain(translate(lang, "v3.answeredCount", { n: 0, total: asked.length }));
    const first = asked[0]!;
    fireEvent.click(within(one(`[data-question="${first}"]`)).getByRole("button", { name: translate(lang, "answer.no") }));
    expect(text(one(`[data-recap="${first}"]`))).toContain(translate(lang, "answer.no"));
    expect(text(one(`[data-recap="${first}"]`))).not.toContain(translate(lang, "v3.notAnswered"));
    expect(memory().input).not.toHaveProperty("lastName");
    expect(JSON.stringify(memory().input)).not.toContain("Zzyzxname");

    // The same two boxes stay on the answer.
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.showAnswer") }));
    await waitFor(() => one("[data-answer]"));
    expect(text(one("[data-profile]"))).toContain("Zzyzxname");
    expect(text(one(`[data-recap="${first}"]`))).toContain(translate(lang, "answer.no"));
    expect(screen.getByRole("navigation", { name: translate(lang, "v3.contents") })).toBeTruthy();
  });

  it("goes from the two buttons to the booklet without opening the form", async () => {
    await openHome("fr", "NE", { form: false });
    await openBooklet("fr", "B2");
    expect(screen.queryByRole("button", { name: translate("fr", "v3.fillForm") })).toBeNull();
    expect(screen.queryByLabelText(translate("fr", "v3.age"))).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.scanAgain") }));
    await waitFor(() => expect(screen.getByRole("button", { name: translate("fr", "v3.fillForm") })).toBeTruthy());
    expect(screen.queryByLabelText(translate("fr", "v3.age"))).toBeNull();
  });

  it("fills the form from the example through the question parser, in memory only", async () => {
    const router = await openHome("fr", "NE");
    const parsed = await facade.parseQuestion(translate("fr", "home.ex1"), "fr");
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${translate("fr", "v3.exampleFill")}`) }));
    await waitFor(() => expect(memory().input).toMatchObject({ ageYears: parsed.ageYears, requestedVaccines: parsed.vaccines }));
    expect(document.querySelector("[data-answer]")).toBeNull(); // the pharmacist still confirms and submits
    expect(router.state.location.searchStr).toBe("");
    expect(sessionStorage.length).toBe(0);
  });
});

describe("V3 booklet: read, confirm, status per vaccine", () => {
  it.each(["fr", "de"] as const)("Confirm all confirms every waiting line at once and unblocks the status (%s)", async (lang) => {
    await openHome(lang, "NE");
    await openBooklet(lang, "B2");
    const waiting = screen.getAllByRole("button", { name: translate(lang, "booklet.confirm") }).length;
    expect(waiting).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: translate(lang, "v3.showStatus") })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.confirmAll", { n: waiting }) }));
    expect(screen.queryAllByRole("button", { name: translate(lang, "booklet.confirm") })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: translate(lang, "v3.confirmAll", { n: waiting }) })).toBeNull();
    expect(memory().review!.entries.filter((entry) => entry.needsPharmacistConfirmation).every((entry) => entry.confirmation === "confirmed")).toBe(true);
    expect(screen.getByRole("button", { name: translate(lang, "v3.showStatus") })).toBeEnabled();
  });

  it.each(["fr", "de"] as const)("shows every entry as written and blocks the status until confirmed (%s)", async (lang) => {
    await openHome(lang, "NE");
    await openBooklet(lang, "B2");
    const review = memory().review!;
    const rows = all("[data-entry]");
    expect(rows.map((row) => row.dataset["entry"])).toEqual(review.entries.map((entry) => entry.line.id));
    for (const entry of review.entries) {
      const row = one(`[data-entry="${entry.line.id}"]`);
      if (entry.line.productRaw) expect(text(row)).toContain(entry.line.productRaw);
      if (entry.dateIso) expect(text(row)).toContain(formatDateCH(entry.dateIso));
      if (entry.needsPharmacistConfirmation) for (const issue of entry.issues) expect(text(row)).toContain(facade.render(issue, lang));
    }
    // The birth date read from the booklet is shown; the name is shown as written (nothing invented).
    expect(screen.getByLabelText(translate(lang, "v3.birthDate"))).toHaveValue(formatDateCH(review.birthDate));
    expect(screen.getByLabelText(translate(lang, "v3.nameAsWritten"))).toHaveValue(review.reading.header.nameRaw ?? "");

    const pending = review.entries.filter((entry) => entry.needsPharmacistConfirmation && entry.confirmation === "pending").length;
    expect(pending).toBeGreaterThan(0);
    const submit = screen.getByRole("button", { name: translate(lang, "v3.showStatus") });
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(document.querySelector("[data-answer]")).toBeNull();

    confirmAll(lang);
    expect(submit).toBeEnabled();
    await showStatus(lang);

    const { input, review: confirmed } = memory();
    expect(input).toMatchObject({ fromBookletId: "B2", pharmacyCanton: "NE", birthDate: review.birthDate });
    const expected = facade.evaluateBooklet(confirmed!, input!);
    expect(expected.verdicts).toHaveLength(8);
    expect(all("[data-row]").map((row) => row.dataset["row"])).toEqual(expected.verdicts.map((verdict) => verdict.vaccine));
    for (const verdict of expected.verdicts) {
      const row = one(`[data-row="${verdict.vaccine}"]`);
      expect(one("[data-status]", row).dataset["status"]).toBe(verdict.status);
      expect(text(one("[data-status]", row))).toBe(translate(lang, statusMeta[verdict.status].key));
      expect(one("[data-permission]", row).dataset["permission"]).toBe(verdict.permission);
    }
  });

  it.each(["fr", "de"] as const)("Show calculation lists the engine's steps in order; dT booster of B2 ends on 07.09.2024 (%s)", async (lang) => {
    await openHome(lang, "NE");
    await openBooklet(lang, "B2");
    confirmAll(lang);
    await showStatus(lang);
    const { input, review } = memory();
    const verdict = facade.evaluateBooklet(review!, input!).verdicts.find((item) => item.vaccine === "dtp_booster")!;
    const row = one('[data-row="dtp_booster"]');
    fireEvent.click(within(row).getAllByRole("button")[0]!);
    fireEvent.click(within(row).getByRole("button", { name: translate(lang, "result.calculation") }));
    const steps = all("[data-step]", row);
    expect(steps).toHaveLength(verdict.calculation.length);
    verdict.calculation.forEach((step, i) => {
      expect(steps[i]!.dataset["step"]).toBe(String(step.step));
      expect(text(steps[i]!)).toContain(facade.render(step.text, lang));
      if (step.citation) expect(text(steps[i]!)).toContain(`“${facade.passageFor(step.citation, lang).shown.quote}”`);
    });
    const final = verdict.calculation.findIndex((step) => step.isResult);
    expect(final).toBeGreaterThanOrEqual(0);
    expect(text(steps[final]!)).toContain("07.09.2024"); // CASE.md, booklet B2: dose at 45 + 20 years
    // Proof A on the opened row.
    expectVerdict(row, verdict, lang);
    openSources(row, lang);
    for (const citation of verdict.citations) expectSource(row, citation, lang);
  });

  it("shows both passages when sources disagree, and the canton change recomputes through the facade", async () => {
    await openHome("fr", "NE");
    await openBooklet("fr", "B2");
    confirmAll("fr");
    await showStatus("fr");
    const before = memory();
    const neVerdict = facade.evaluateBooklet(before.review!, before.input!).verdicts.find((item) => item.vaccine === "pneumococcal")!;
    const row = one('[data-row="pneumococcal"]');
    fireEvent.click(within(row).getAllByRole("button")[0]!);
    const impacting = neVerdict.conflicts.filter((item) => item.impactsThisPatient);
    expect(impacting.length).toBeGreaterThan(0);
    for (const item of impacting) {
      const box = one(`[data-conflict="${item.conflict.id}"]`, row);
      expect(item.conflict.values.length).toBeGreaterThanOrEqual(2);
      for (const side of item.conflict.values) {
        expect(text(box)).toContain(facade.tableTextFor(side.value, "fr"));
        if (side.citation) expect(text(box)).toContain(`“${facade.passageFor(side.citation, "fr").shown.quote}”`);
      }
      expect(text(box)).toContain(facade.render(item.applied, "fr"));
    }
    expect(one("[data-permission]", row).dataset["permission"]).toBe(neVerdict.permission);

    fireEvent.click(screen.getByRole("button", { name: "to-zh" }));
    await waitFor(() => expect(memory().input?.pharmacyCanton).toBe("ZH"));
    const after = memory();
    expect(after.input?.fromBookletId).toBe("B2"); // same provenance, no fallback to a plain consultation
    const zhVerdict = facade.evaluateBooklet(after.review!, after.input!).verdicts.find((item) => item.vaccine === "pneumococcal")!;
    expect(zhVerdict.permission).not.toBe(neVerdict.permission);
    expect(one('[data-row="pneumococcal"] [data-permission]').dataset["permission"]).toBe(zhVerdict.permission);
  });

  it("gives the same statuses, permissions and dates in German and French", async () => {
    await openHome("fr", "NE");
    await openBooklet("fr", "B2");
    confirmAll("fr");
    await showStatus("fr");
    for (const row of all("[data-row]")) fireEvent.click(within(row).getAllByRole("button")[0]!); // open one after the other
    const snapshot = () => all("[data-row]").map((row) => [row.dataset["row"], one("[data-status]", row).dataset["status"], one("[data-permission]", row).dataset["permission"]]);
    const open = () => { fireEvent.click(within(one('[data-row="zoster"]')).getAllByRole("button")[0]!); return dates(one('[data-row="zoster"]')); };
    const frCodes = snapshot();
    const frDates = open();
    const frLabel = text(one('[data-row="zoster"] [data-status]'));
    fireEvent.click(screen.getByRole("button", { name: "to-de" }));
    await waitFor(() => expect(text(one('[data-row="zoster"] [data-status]'))).not.toBe(frLabel));
    expect(snapshot()).toEqual(frCodes);
    expect(dates(one('[data-row="zoster"]'))).toEqual(frDates);
    expect(frDates).toContain("15.12.2026"); // CASE.md, booklet B2: zoster dose 2
  });
});

describe("V3 question box of the answer: the parser names facts, the engine answers", () => {
  function askInBox(lang: MandatoryLang, question: string) {
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.chat") }));
    fireEvent.change(one("[data-chat] input:not([type=file])"), { target: { value: question } });
    fireEvent.click(screen.getByRole("button", { name: translate(lang, "v3.chatSend") }));
  }

  it("a vaccine named in the box is added to the input and evaluated through the facade", async () => {
    await openHome("fr", "BE");
    await fillForm("fr", 78, ["rsv"]);
    const question = translate("fr", "vaccine.zoster");
    const parsed = await facade.parseQuestion(question, "fr");
    expect(parsed.vaccines).toContain("zoster");
    askInBox("fr", question);
    await waitFor(() => expect(memory().input?.requestedVaccines).toEqual(["rsv", ...parsed.vaccines.filter((id) => id !== "rsv")]));
    const { input, result } = memory();
    expect(input).toMatchObject({ ageYears: 78, pharmacyCanton: "BE" });
    expect(result).toEqual(facade.evaluateConsultation(input!));
    const verdict = result!.verdicts.find((item) => item.vaccine === "zoster")!;
    expect(one("[data-status]", one('[data-verdict="zoster"]')).dataset["status"]).toBe(verdict.status);
    expect(text(one("[data-chat-status]"))).toBe(translate("fr", "v3.chatUpdated"));
  });

  it("a brand question shows the parser's refusal template and changes nothing", async () => {
    await openHome("fr", "BE");
    await fillForm("fr", 78, ["rsv"]);
    const before = memory();
    const question = "Quelle marque de vaccin contre le zona ?";
    const parsed = await facade.parseQuestion(question, "fr");
    expect(parsed.refusal).not.toBeNull();
    askInBox("fr", question);
    await waitFor(() => one("[data-chat-refusal]"));
    expect(text(one("[data-chat-refusal]"))).toContain(facade.render(parsed.refusal!.message, "fr").replace(/ /g, " "));
    expect(memory().input).toEqual(before.input);
    expect(memory().result).toEqual(before.result);
  });

  it("a text that names nothing says so and changes nothing", async () => {
    await openHome("de", "BE");
    await fillForm("de", 78, ["rsv"]);
    const before = memory();
    askInBox("de", "xyzzy");
    await waitFor(() => expect(text(one("[data-chat-status]"))).toBe(translate("de", "v3.chatNotUnderstood")));
    expect(memory().input).toEqual(before.input);
  });

  it("a photo added in the box opens the booklet review", async () => {
    await openHome("fr", "NE");
    await fillForm("fr", 67, ["zoster"]);
    reader.next = mockDemoBooklets()[0]!;
    fireEvent.click(screen.getByRole("button", { name: translate("fr", "v3.chat") }));
    fireEvent.change(one("[data-chat-files]"), { target: { files: [new File(["fictional"], "page.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => one("[data-booklet-recap]"));
    expect(memory().review?.reading.bookletId).toBe(reader.next.reading.bookletId);
    expect(memory().result).toBeNull();
  });
});

describe("V3 birth date: the separators a pharmacist types", () => {
  it.each(["02/08/1959", "02-08-1959", "2.8.1959", "02.08.1959"])("%s gives the age at once", async (typed) => {
    await openHome("fr", "NE");
    const ageField = screen.getByLabelText(translate("fr", "v3.age"));
    fireEvent.change(screen.getByLabelText(translate("fr", "v3.birthDate")), { target: { value: typed } });
    const age = facade.ageFromBirthDate("1959-08-02", facade.newPatientInput().referenceDate);
    expect(ageField).toHaveValue(String(age));
  });
});
