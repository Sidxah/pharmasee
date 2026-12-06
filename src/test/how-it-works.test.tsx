import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import { HowItWorksPage, HowItWorksView } from "@/components/kb/HowItWorksPage";
import { formatDateCH } from "@/i18n/display";
import { translate } from "@/i18n/ui";
import type { Citation, KnowledgeBase, MandatoryLang, Rule } from "@/lib/contracts";
import { describeRule, getKnowledgeBase, passageFor, render as renderRef, tableTextFor } from "@/lib/engine";

// Every expectation below is read from the knowledge base or the facade: no count, version, date,
// rule id or sentence is written in this file.
const kb = () => getKnowledgeBase();
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
const one = (selector: string) => {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Not on the page: ${selector}`);
  return found;
};
const shownRuleIds = () => [...document.querySelectorAll("[data-rule]")].map((row) => row.getAttribute("data-rule"));
const dtBooster = (): Rule => {
  const rule = kb().rules.find((item) => item.vaccine === "dtp_booster" && item.type === "booster_every_n_years");
  if (!rule) throw new Error("The knowledge base has no dT booster rule");
  return rule;
};
const firstCitation = (rule: Rule): Citation => {
  const citation = rule.citations[0];
  if (!citation) throw new Error(`Rule ${rule.id} has no citation`);
  return citation;
};

/** Opens /how-it-works directly (no click from another page), in the given language. */
async function openPage(lang: MandatoryLang = "de") {
  function Shell() {
    const state = useAppState();
    return (
      <>
        <button type="button" onClick={() => state.setLang("de")}>to-de</button>
        <button type="button" onClick={() => state.setLang("fr")}>to-fr</button>
        <Outlet />
      </>
    );
  }
  const root = createRootRoute({ component: Shell });
  const page = createRoute({ getParentRoute: () => root, path: "/how-it-works", component: HowItWorksPage });
  const router = createRouter({ routeTree: root.addChildren([page]), history: createMemoryHistory({ initialEntries: ["/how-it-works"] }) });
  render(<AppStateProvider><RouterProvider router={router} /></AppStateProvider>);
  await screen.findByRole("heading", { level: 2, name: translate("de", "how.sources.title") });
  if (lang === "fr") {
    fireEvent.click(screen.getByRole("button", { name: "to-fr" }));
    await screen.findByRole("heading", { level: 2, name: translate("fr", "how.rules.title") });
  }
  return router;
}

function renderView(knowledge: KnowledgeBase | null, lang: MandatoryLang = "de", props: { failed?: boolean; onRetry?: () => void } = {}) {
  localStorage.setItem("vn.lang", lang);
  return render(<AppStateProvider><HowItWorksView kb={knowledge} {...props} /></AppStateProvider>);
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("How it works: sources and version", () => {
  it("opens by direct link and lists every source with its version string, date and link", async () => {
    const router = await openPage();
    expect(router.state.location.pathname).toBe("/how-it-works");
    expect(router.state.location.searchStr).toBe("");

    const sources = kb().sources;
    expect(sources.length).toBeGreaterThan(0);
    expect(screen.getByText(translate("de", "how.sources.count", { n: sources.length }))).toBeInTheDocument();
    expect(document.querySelectorAll("[data-source-row]")).toHaveLength(sources.length);
    for (const source of sources) {
      const row = within(one(`[data-source-row="${source.id}"]`));
      expect(row.getAllByText(source.id, { exact: true }).length).toBeGreaterThan(0);
      expect(row.getByText(source.title, { exact: true })).toBeInTheDocument();
      expect(row.getAllByText(source.dateVersionRaw, { exact: true }).length).toBeGreaterThan(0);
      if (source.versionDate) expect(row.getAllByText(formatDateCH(source.versionDate), { exact: true }).length).toBeGreaterThan(0);
      if (source.url) expect(row.getByRole("link")).toHaveAttribute("href", source.url);
      else expect(row.queryByRole("link")).toBeNull();
    }
    // The documents of the case and the cantonal table are among them, each with a version date.
    for (const id of ["D01", "D02", "D03", "D04", "D05", "T01"]) {
      const source = sources.find((item) => item.id === id);
      expect(source?.versionDate, id).toBeTruthy();
    }
  });

  it("shows the knowledge version and its dates from the knowledge base", async () => {
    await openPage();
    const meta = within(one("[data-kb-meta]"));
    expect(meta.getByText(kb().knowledgeVersion, { exact: true })).toBeInTheDocument();
    expect(meta.getAllByText(formatDateCH(kb().dataFreezeDate)).length).toBeGreaterThan(0);
    expect(meta.getAllByText(formatDateCH(kb().defaultReferenceDate)).length).toBeGreaterThan(0);
    expect(one("[data-kb-version]")).toHaveTextContent(translate("de", "how.footer.version", { version: kb().knowledgeVersion }));
    for (const entry of kb().changeLog) {
      const item = within(one(`[data-change="${entry.version}"]`));
      expect(item.getByText(entry.summary.de, { exact: true })).toBeInTheDocument();
      expect(item.getByText(formatDateCH(entry.date))).toBeInTheDocument();
      expect(item.getByText(entry.approvedBy ? translate("de", "how.changes.approvedBy", { who: entry.approvedBy }) : translate("de", "how.changes.pending"))).toBeInTheDocument();
    }
  });
});

describe("How it works: rules", () => {
  it("lists every rule with the facade sentence, then the vaccine filter « Zona » keeps only the zoster rules", async () => {
    await openPage("fr");
    const rules = kb().rules;
    expect(shownRuleIds()).toEqual(rules.map((rule) => rule.id));
    expect(one("[data-rule-count]")).toHaveTextContent(translate("fr", "how.rules.count", { n: rules.length, total: rules.length }));
    for (const rule of rules) {
      expect(within(one(`[data-rule="${rule.id}"]`)).getByText(renderRef(describeRule(rule), "fr"), { exact: true })).toBeInTheDocument();
    }

    const zona = translate("fr", "vaccine.zoster");
    expect(zona).toContain("Zona");
    const filter = within(screen.getByRole("group", { name: translate("fr", "how.filter.vaccine") }));
    fireEvent.click(filter.getByRole("button", { name: zona }));
    const zoster = rules.filter((rule) => rule.vaccine === "zoster");
    expect(zoster.length).toBeGreaterThan(0);
    expect(zoster.length).toBeLessThan(rules.length);
    expect(shownRuleIds()).toEqual(zoster.map((rule) => rule.id));
    expect(one("[data-rule-count]")).toHaveTextContent(translate("fr", "how.rules.count", { n: zoster.length, total: rules.length }));
    expect(filter.getByRole("button", { name: zona })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(filter.getByRole("button", { name: translate("fr", "how.filter.all") }));
    expect(shownRuleIds()).toHaveLength(rules.length);
  });

  it("the search « 20 Jahre » finds the dT booster rule in German, by its sentence and its passages", async () => {
    await openPage("de");
    const rules = kb().rules;
    const rule = dtBooster();
    const sentence = renderRef(describeRule(rule), "de");
    expect(sentence).toContain("20 Jahre");

    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.search")), { target: { value: "20 Jahre" } });
    const expected = rules.filter((item) =>
      [renderRef(describeRule(item), "de"), ...item.citations.flatMap((c) => [c.quote, passageFor(c, "de").shown.quote])]
        .some((text) => flat(text).includes("20 Jahre")),
    );
    expect(shownRuleIds()).toEqual(expected.map((item) => item.id));
    expect(shownRuleIds()).toContain(rule.id);
    expect(expected.length).toBeLessThan(rules.length);
    const row = within(one(`[data-rule="${rule.id}"]`));
    expect(row.getByText(sentence, { exact: true })).toBeInTheDocument();
    expect(row.getByText(translate("de", "vaccine.dtp_booster"), { exact: true })).toBeInTheDocument();
    // The first passage is shown through the facade, in the language of the screen.
    const shown = passageFor(firstCitation(rule), "de").shown;
    expect(row.getByText(`“${shown.quote}”`, { exact: true })).toBeInTheDocument();
    expect(row.getAllByText(shown.version, { exact: false }).length).toBeGreaterThan(0);

    // The sentence written by the facade is searched too, not only the passages.
    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.search")), { target: { value: sentence } });
    expect(shownRuleIds()).toEqual(rules.filter((item) => renderRef(describeRule(item), "de") === sentence).map((item) => item.id));
    expect(shownRuleIds()).toContain(rule.id);

    // Upper or lower case, same rows; a text found nowhere gives the "no rule" line, never a guess.
    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.search")), { target: { value: "20 JAHRE" } });
    expect(shownRuleIds()).toEqual(expected.map((item) => item.id));
    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.search")), { target: { value: "zzzz-not-in-any-rule" } });
    expect(shownRuleIds()).toEqual([]);
    expect(screen.getByText(translate("de", "how.rules.none"))).toBeInTheDocument();
  });

  it("filters by rule type and layer with labels in both languages", async () => {
    await openPage("de");
    const rules = kb().rules;
    const rule = dtBooster();
    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.type")), { target: { value: rule.type } });
    expect(shownRuleIds()).toEqual(rules.filter((item) => item.type === rule.type).map((item) => item.id));
    fireEvent.change(screen.getByLabelText(translate("de", "how.filter.layer")), { target: { value: rule.layer } });
    expect(shownRuleIds()).toEqual(rules.filter((item) => item.type === rule.type && item.layer === rule.layer).map((item) => item.id));
    const row = within(one(`[data-rule="${rule.id}"]`));
    expect(row.getByText(translate("de", `ruleType.${rule.type}`))).toBeInTheDocument();
    expect(row.getByText(translate("de", `reviewStatus.${rule.reviewStatus}`))).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "to-fr" }));
    const frRow = within(await screen.findByText(renderRef(describeRule(rule), "fr"), { exact: true }).then((node) => node.closest<HTMLElement>("[data-rule]")!));
    expect(frRow.getByText(translate("fr", `ruleType.${rule.type}`))).toBeInTheDocument();
    expect(frRow.getByText(translate("fr", `ruleLayer.${rule.layer}`))).toBeInTheDocument();
    expect(frRow.getByText(`“${passageFor(firstCitation(rule), "fr").shown.quote}”`, { exact: true })).toBeInTheDocument();
    // The filter survives the language switch: same rows, other language.
    expect(shownRuleIds()).toEqual(rules.filter((item) => item.type === rule.type && item.layer === rule.layer).map((item) => item.id));
  });
});

describe("How it works: conflicts", () => {
  it.each(["de", "fr"] as const)("shows the Neuchâtel conflicts and the tetanus-after-injury conflict with every side (%s)", async (lang) => {
    await openPage(lang);
    const conflicts = kb().conflicts;
    const neuchatel = conflicts.filter((conflict) => conflict.canton === "NE" && conflict.severity !== "info");
    const tetanus = conflicts.filter((conflict) => conflict.type === "document_vs_document" && conflict.vaccine === "dtp_booster");
    expect(neuchatel.length).toBeGreaterThan(0);
    expect(tetanus.length).toBeGreaterThan(0);

    for (const conflict of [...neuchatel, ...tetanus]) {
      const entry = one(`[data-conflict="${conflict.id}"]`);
      const sides = entry.querySelectorAll<HTMLElement>("[data-side]");
      expect(sides).toHaveLength(conflict.values.length);
      conflict.values.forEach((side, i) => {
        const shownSide = sides[i];
        if (!shownSide) throw new Error(`Side ${i} of ${conflict.id} is not on the page`);
        expect(shownSide).toHaveAttribute("data-side", side.sourceId);
        expect(within(shownSide).getByText(tableTextFor(side.value, lang), { exact: true })).toBeInTheDocument();
        if (side.citation) expect(within(shownSide).getByText(`“${passageFor(side.citation, lang).shown.quote}”`, { exact: true })).toBeInTheDocument();
      });
      expect(within(entry).getByText(translate(lang, `conflictPolicy.${conflict.policy}`), { exact: true })).toBeInTheDocument();
      expect(within(entry).getByText(renderRef(conflict.whereToCheck, lang), { exact: true })).toBeInTheDocument();
      expect(within(entry).getByText(translate(lang, `conflictStatus.${conflict.status}`), { exact: true })).toBeInTheDocument();
    }
  });

  it("folds the information notes until asked, and filters by canton", async () => {
    await openPage("de");
    const conflicts = kb().conflicts;
    const notes = conflicts.filter((conflict) => conflict.severity === "info");
    const main = conflicts.filter((conflict) => conflict.severity !== "info");
    const shownIds = () => [...document.querySelectorAll("[data-conflict]")].map((node) => node.getAttribute("data-conflict"));
    expect([...shownIds()].sort()).toEqual(main.map((conflict) => conflict.id).sort());
    expect(one("[data-conflict-count]")).toHaveTextContent(translate("de", "how.conflicts.count", { n: main.length, total: conflicts.length }));

    fireEvent.change(screen.getByLabelText(translate("de", "how.conflicts.canton")), { target: { value: "NE" } });
    expect([...shownIds()].sort()).toEqual(main.filter((conflict) => conflict.canton === "NE").map((conflict) => conflict.id).sort());

    fireEvent.change(screen.getByLabelText(translate("de", "how.conflicts.canton")), { target: { value: "all" } });
    fireEvent.click(screen.getByRole("button", { name: translate("de", "how.conflicts.showInfo", { n: notes.length }) }));
    expect(shownIds()).toHaveLength(conflicts.length);
    expect(one("[data-conflict-count]")).toHaveTextContent(translate("de", "how.conflicts.count", { n: conflicts.length, total: conflicts.length }));
  });
});

describe("How it works: test score", () => {
  it.each(["de", "fr"] as const)("says « not measured yet » and shows no number when the score is null (%s)", (lang) => {
    renderView({ ...kb(), testScore: null }, lang);
    const block = one("[data-test-score]");
    expect(block).toHaveAttribute("data-test-score", "none");
    expect(block).toHaveTextContent(translate(lang, "how.score.notMeasured"));
    expect(block.textContent).not.toMatch(/\d/);
    const section = one("#how-score");
    expect(within(section).getByRole("heading", { name: translate(lang, "how.score.title") })).toBeInTheDocument();
    expect(section.textContent).not.toMatch(/\d/);
  });

  it("shows exactly the stored figures when a score is measured", () => {
    const score = { passed: 3, total: 7, deFrIdentical: 5, runAt: "2026-11-30" };
    renderView({ ...kb(), testScore: score });
    const block = one("[data-test-score]");
    expect(block).toHaveAttribute("data-test-score", "measured");
    expect(within(block).getByText(translate("de", "how.score.passed", { passed: score.passed, total: score.total }))).toBeInTheDocument();
    expect(within(block).getByText(translate("de", "how.score.deFr", { n: score.deFrIdentical, total: score.total }))).toBeInTheDocument();
    expect(within(block).getByText(translate("de", "how.score.runAt", { date: formatDateCH(score.runAt) }))).toBeInTheDocument();
    expect(screen.queryByText(translate("de", "how.score.notMeasured"))).toBeNull();
  });

  it("leaves out the DE/FR line when that figure was not measured", () => {
    renderView({ ...kb(), testScore: { passed: 2, total: 4, deFrIdentical: null, runAt: "2026-11-30" } });
    const block = one("[data-test-score]");
    expect(block.querySelectorAll("p")).toHaveLength(2);
    expect(block.textContent).not.toContain(translate("de", "how.score.deFr", { n: 0, total: 4 }).split(":")[0]);
  });

  it("shows the score of the knowledge base in use, or « not measured yet »", async () => {
    await openPage();
    const score = kb().testScore;
    const block = one("[data-test-score]");
    if (score === null) expect(block).toHaveTextContent(translate("de", "how.score.notMeasured"));
    else expect(block).toHaveTextContent(translate("de", "how.score.passed", { passed: score.passed, total: score.total }));
  });
});

describe("How it works: labels and loading", () => {
  it("has every section title and static text in German and in French", async () => {
    await openPage("de");
    const titles = ["how.build.title", "how.sources.title", "how.rules.title", "how.conflicts.title", "how.score.title", "how.changes.title", "how.guardrails.title"] as const;
    const texts = [
      "how.lead", "how.privacy.text",
      "how.build.step1.text", "how.build.step2.text", "how.build.step3.text", "how.build.step4.text", "how.build.step5.text",
      "how.guardrails.g1.text", "how.guardrails.g2.text", "how.guardrails.g3.text", "how.guardrails.g4.text", "how.guardrails.g5.text", "how.guardrails.g6.text",
    ] as const;
    for (const lang of ["de", "fr"] as const) {
      fireEvent.click(screen.getByRole("button", { name: `to-${lang}` }));
      expect(await screen.findByRole("heading", { level: 1, name: translate(lang, "page.howItWorks") })).toBeInTheDocument();
      for (const key of titles) expect(screen.getByRole("heading", { level: 2, name: translate(lang, key) })).toBeInTheDocument();
      for (const key of texts) expect(screen.getByText(translate(lang, key), { exact: true })).toBeInTheDocument();
    }
    for (const key of [...titles, ...texts]) expect(translate("de", key)).not.toBe(translate("fr", key));
    // Only the language and the pharmacy canton may be stored; nothing in the address.
    expect(Object.keys(localStorage).every((key) => key === "vn.lang" || key === "vn.pharmacyCanton")).toBe(true);
    expect(sessionStorage.length).toBe(0);
  });

  it("shows the static parts and a loading line while the knowledge base is not there, never a number", () => {
    renderView(null, "fr");
    expect(screen.getByRole("status")).toHaveTextContent(translate("fr", "how.loading"));
    expect(screen.getByRole("heading", { level: 2, name: translate("fr", "how.build.title") })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: translate("fr", "how.guardrails.title") })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: translate("fr", "how.rules.title") })).toBeNull();
    expect(document.querySelector("[data-test-score], [data-kb-meta], [data-kb-version], [data-rule], [data-conflict]")).toBeNull();
  });

  it("says so when the knowledge base cannot be loaded, and offers to retry", () => {
    const retry = vi.fn();
    renderView(null, "de", { failed: true, onRetry: retry });
    expect(screen.getByRole("alert")).toHaveTextContent(translate("de", "how.loadFailed"));
    fireEvent.click(screen.getByRole("button", { name: translate("de", "common.retry") }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-test-score]")).toBeNull();
  });
});
