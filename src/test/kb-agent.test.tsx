import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppStateProvider, useAppState } from "@/components/app/AppState";
import {
  AGENT_URL,
  KbAgentPanel,
  type AgentChange,
  type AgentCheck,
  type AgentFile,
  type AgentProposal,
  type PermissionItem,
  type RuleItem,
  type AgentScan,
} from "@/components/kbagent/KbAgentPanel";
import { translate } from "@/i18n/ui";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const table: AgentFile = {
  file: "02_Cantonal_table.xlsx",
  sourceId: "T01",
  kind: "table",
  status: "unchanged",
  sha256: "5a4e619432aa",
  knownSha256: "5a4e619432aa",
  citedBy: 208,
};
const plan: AgentFile = {
  file: "01_Official_documents/plan.pdf",
  sourceId: "D01",
  kind: "pdf",
  status: "unchanged",
  sha256: "2b1612b9f2aa",
  knownSha256: "2b1612b9f2aa",
  citedBy: 40,
};
const bulletin: AgentFile = { ...plan, file: "01_Official_documents/rsv.pdf", sourceId: "D05" };
const scan: AgentScan = { knowledgeVersion: "2026-12-05.1", files: [plan, bulletin, table] };
const base: AgentCheck = {
  ...scan,
  verdict: "unchanged",
  newFiles: [],
  changedPages: {},
  rulesOnChangedPages: [],
  issues: [],
  proposal: null,
  seconds: 0.1,
};
const green = { passed: 16, total: 16, safetyErrors: 0, safetyDetails: [] };
const pharmaSuisse = {
  docId: "D04",
  title: "Erlaubte Impfungen in der Apotheke nach Kantonen",
  url: "https://pharmasuisse.org/list.pdf",
  version: "Stand 11.11.2026",
};
const nePneumo: PermissionItem = {
  id: "perm:NE|pneumococcal",
  kind: "permission",
  key: "NE|pneumococcal",
  labelBefore: "Not in cantonal list",
  labelAfter: "Allowed",
  minAgeBefore: null,
  minAgeAfter: "16",
  sourceIds: ["T01"],
  tests: green,
  source: {
    docId: "T01",
    title: "Cantonal table: vaccinations allowed in pharmacies",
    url: null,
    version: "Freeze date 02.12.2026",
    row: 103,
    rowSources: [pharmaSuisse],
    rowDate: "11.11.2026",
  },
};
const proposal: AgentProposal = {
  id: "2026-12-05-agent",
  permissions: [
    { key: "NE|pneumococcal", labelBefore: "Not in cantonal list", labelAfter: "Allowed" },
  ],
  conflictsAdded: [],
  conflictsRemoved: ["NE|pneumococcal|status"],
  rules: [],
  testsBefore: green,
  testsAfter: green,
  items: [nePneumo],
};

type Call = { url: string; body: unknown };

function agentReplying(
  check: AgentCheck,
  apply: { status: number; body: unknown } = { status: 200, body: { version: "2026-12-05.2" } },
  scanned: AgentScan = scan,
) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const reply = url.endsWith("/scan")
      ? { status: 200, body: scanned }
      : url.endsWith("/check")
        ? { status: 200, body: check }
        : apply;
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return { fetchImpl, calls };
}

function LangSwitch() {
  const { setLang } = useAppState();
  return <button onClick={() => setLang("fr")}>FR</button>;
}

function show(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
  render(
    <AppStateProvider>
      <LangSwitch />
      <KbAgentPanel fetchImpl={fetchImpl} />
    </AppStateProvider>,
  );
}

async function check(lang: "de" | "fr" = "de") {
  if (lang === "fr") fireEvent.click(screen.getByRole("button", { name: "FR" }));
  fireEvent.click(await screen.findByRole("button", { name: translate(lang, "kbAgent.check") }));
}

function heading(lang: "de" | "fr", key: Parameters<typeof translate>[1]) {
  return screen.queryByRole("heading", { name: translate(lang, key) });
}

describe("knowledge-base agent page", () => {
  it("says how to start the agent when it does not answer", async () => {
    show(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(translate("de", "kbAgent.offline"));
  });

  it("shows only that every file is up to date, then 'nothing to do'", async () => {
    const { fetchImpl, calls } = agentReplying(base);
    show(fetchImpl);
    expect(await screen.findByText(translate("de", "kbAgent.tracked"))).toBeInTheDocument();
    expect(screen.getByText("02 Cantonal table")).toBeInTheDocument(); // tracked documents by name, no count
    expect(screen.queryByText(/2026-12-05\.1/)).toBeNull(); // no knowledge version for the pharmacist
    expect(screen.queryByText("plan.pdf")).toBeNull(); // unchanged files are not listed
    expect(screen.queryByText("5a4e619432aa")).toBeNull();
    await check();
    expect(
      await screen.findByText(translate("de", "kbAgent.verdict.unchanged")),
    ).toBeInTheDocument();
    expect(calls.map((c) => c.url)).toEqual([`${AGENT_URL}/scan`, `${AGENT_URL}/check`]);
    expect(heading("de", "kbAgent.suggestions")).toBeNull();
    expect(heading("de", "kbAgent.signature")).toBeNull();
  });

  it.each(["de", "fr"] as const)(
    "lists only the updated file when it changes no rule (%s)",
    async (lang) => {
      const { fetchImpl } = agentReplying({
        ...base,
        verdict: "no_rule_change",
        files: [plan, bulletin, { ...table, status: "modified", sha256: "ffffffffffff" }],
      });
      show(fetchImpl);
      await check(lang);
      expect(
        await screen.findByText(translate(lang, "kbAgent.verdict.no_rule_change")),
      ).toBeInTheDocument();
      expect(heading(lang, "kbAgent.updatedFiles")).toBeInTheDocument();
      expect(screen.getByText(translate(lang, "kbAgent.status.modified"))).toBeInTheDocument();
      expect(screen.getByText("02 Cantonal table")).toBeInTheDocument(); // a document name, no file code
      expect(screen.queryByText("plan")).toBeNull();
      expect(heading(lang, "kbAgent.suggestions")).toBeNull();
    },
  );

  it.each(["de", "fr"] as const)(
    "without a model, lists the rules to re-read on the changed pages (%s)",
    async (lang) => {
      const { fetchImpl } = agentReplying({
        ...base,
        verdict: "review_needed",
        files: [plan, { ...bulletin, status: "modified" }, table],
        changedPages: { D05: [4] },
        rulesOnChangedPages: ["RSV.REC.PREGNANCY"],
        issues: [{ id: "RSV.REC.PREGNANCY", check: "quote", message: "D05 p4: quote not found" }],
        llmError: "no_key",
      });
      show(fetchImpl);
      await check(lang);
      expect(
        await screen.findByText(translate(lang, "kbAgent.verdict.review_needed")),
      ).toBeInTheDocument();
      expect(
        screen.getByText(translate(lang, "kbAgent.pages", { pages: "4" })),
      ).toBeInTheDocument();
      expect(heading(lang, "kbAgent.toReview")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(translate(lang, "kbAgent.llm.error"));
      expect(screen.queryByText(/no_key/)).toBeNull();
      expect(screen.queryByText(/quote not found/)).toBeNull(); // validator messages are not shown
      expect(screen.queryByText(/RSV\.REC\.PREGNANCY/)).toBeNull(); // the vaccine, not the rule id
      expect(screen.getAllByText(translate(lang, "vaccine.rsv"))).toHaveLength(2);
      expect(screen.queryByRole("button", { name: translate(lang, "kbAgent.apply") })).toBeNull();
    },
  );

  it("says when a changed document cannot be read, instead of listing it as a rule", async () => {
    const { fetchImpl } = agentReplying({
      ...base,
      verdict: "review_needed",
      files: [{ ...plan, status: "modified" }, bulletin, { ...table, status: "modified" }],
      issues: [
        {
          id: "pipeline",
          check: "assemble",
          message: "Overview differs from Rules: Overview JU / RSV",
        },
      ],
    });
    show(fetchImpl);
    await check("fr");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      translate("fr", "kbAgent.unreadable"),
    );
    expect(screen.queryByText(translate("fr", "kbAgent.issues"))).toBeNull();
    expect(screen.queryByText("pipeline")).toBeNull();
  });

  it("a cantonal row change is shown before → after, and applied only with a signature", async () => {
    const { fetchImpl, calls } = agentReplying({
      ...base,
      verdict: "proposal",
      files: [plan, bulletin, { ...table, status: "modified" }],
      proposal,
    });
    show(fetchImpl);
    await check();
    const card = await screen.findByTestId("kb-suggestion");
    expect(card).toHaveTextContent(
      `${translate("de", "canton.NE")} · ${translate("de", "vaccine.pneumococcal")}`,
    );
    expect(within(card).getByText(translate("de", "kbAgent.perm.notListed"))).toHaveClass(
      "line-through",
    );
    expect(card).toHaveTextContent(translate("de", "kbAgent.perm.allowed"));
    // its source: the table row and what that row cites
    const source = within(card).getByTestId("kb-item-source");
    expect(source).toHaveTextContent(translate("de", "kbAgent.tableRow", { row: 103 }));
    expect(within(source).getByRole("link", { name: /Erlaubte Impfungen/ })).toHaveAttribute(
      "href",
      "https://pharmasuisse.org/list.pdf",
    );
    expect(card).toHaveTextContent(translate("de", "kbAgent.itemTests", { passed: 16, total: 16 }));
    expect(heading("de", "kbAgent.signature")).toBeInTheDocument();
    expect(screen.getByText(translate("de", "kbAgent.signatureNote"))).toBeInTheDocument();
    const apply = () => screen.getByRole("button", { name: /Angenommene Änderungen übernehmen/ });
    fireEvent.change(screen.getByLabelText(translate("de", "kbAgent.approver")), {
      target: { value: "  Anis " },
    });
    expect(apply()).toBeDisabled(); // no decision yet
    fireEvent.click(within(card).getByRole("button", { name: translate("de", "kbAgent.accept") }));
    expect(apply()).toBeEnabled();
    fireEvent.click(apply());
    expect(await screen.findByRole("status")).toHaveTextContent(translate("de", "kbAgent.applied"));
    expect(calls.find((c) => c.url.endsWith("/apply"))?.body).toEqual({
      id: "2026-12-05-agent",
      by: "Anis",
      accepted: ["perm:NE|pneumococcal"],
    });
  });

  it("a change with a safety error cannot be accepted, only rejected", async () => {
    const unsafe = { passed: 15, total: 16, safetyErrors: 1, safetyDetails: ["04-b2-ne-67"] };
    const { fetchImpl } = agentReplying({
      ...base,
      verdict: "proposal",
      proposal: { ...proposal, items: [{ ...nePneumo, tests: unsafe }] },
    });
    show(fetchImpl);
    await check("fr");
    const card = await screen.findByTestId("kb-suggestion");
    expect(card).toHaveTextContent(translate("fr", "kbAgent.itemBlocked", { n: 1 }));
    expect(
      within(card).getByRole("button", { name: translate("fr", "kbAgent.accept") }),
    ).toBeDisabled();
    fireEvent.click(within(card).getByRole("button", { name: translate("fr", "kbAgent.reject") }));
    fireEvent.change(screen.getByLabelText(translate("fr", "kbAgent.approver")), {
      target: { value: "Anis" },
    });
    expect(screen.getByText(translate("fr", "kbAgent.noneAccepted"))).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Appliquer les changements acceptés/ }),
    ).toBeDisabled();
  });

  it("shows the agent's refusal as an error", async () => {
    const { fetchImpl } = agentReplying(
      { ...base, verdict: "proposal", proposal },
      { status: 422, body: { error: "proposal 2026-12-05-agent is approved, not proposed" } },
    );
    show(fetchImpl);
    await check();
    fireEvent.change(await screen.findByLabelText(translate("de", "kbAgent.approver")), {
      target: { value: "Anis" },
    });
    fireEvent.click(screen.getByRole("button", { name: translate("de", "kbAgent.accept") }));
    fireEvent.click(screen.getByRole("button", { name: /Angenommene Änderungen übernehmen/ }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("is approved, not proposed"),
    );
  });

  describe("the language model's reading of a changed PDF (D38)", () => {
    const oldQuote =
      "Für Personen mit einer Immundefizienz sind dT-Auffrischimpfungen weiterhin alle 10 Jahre empfohlen.";
    const newQuote = oldQuote.replace("alle 10", "alle 5");
    const kept = { docId: "D01", page: 15, quote: "Intervall von 20 Jahren" };
    const modified: AgentChange = {
      action: "modify",
      ruleId: "DTP.BOOST.AGE_AT_DOSE",
      reason: {
        de: "Impfplan S. 7: dT-Auffrischung bei Immundefizienz neu alle 5 Jahre.",
        fr: "Plan p. 7 : rappel dT tous les 5 ans en cas d'immunodéficience.",
      },
      accepted: true,
      messages: [],
      before: { modifiers: [{ if: "immunodeficiency", years: 10 }], catchUpMissedBoosters: false },
      after: { modifiers: [{ if: "immunodeficiency", years: 5 }], catchUpMissedBoosters: false },
      quotesBefore: [kept, { docId: "D01", page: 7, quote: oldQuote }],
      quotesAfter: [kept, { docId: "D01", page: 7, quote: newQuote }],
    };
    const rejected: AgentChange = {
      action: "modify",
      ruleId: "TBE.BOOSTER",
      reason: "booster every 7 years",
      accepted: false,
      messages: ["[quote] quote not found verbatim on D01 p22"],
    };
    const dtRule: RuleItem = {
      id: "rule:DTP.BOOST.AGE_AT_DOSE",
      kind: "rule",
      ruleId: "DTP.BOOST.AGE_AT_DOSE",
      action: "modify",
      reason: modified.reason,
      quotesBefore: modified.quotesBefore ?? [],
      quotesAfter: modified.quotesAfter ?? [],
      sourceIds: ["D01"],
      tests: green,
      sources: [
        {
          docId: "D01",
          title: "Schweizerischer Impfplan 2026",
          url: "https://www.bag.admin.ch/plan.pdf",
          version: "Stand Februar 2026",
        },
      ],
    };
    const read: AgentCheck = {
      ...base,
      verdict: "proposal",
      files: [{ ...plan, status: "modified" }, bulletin, table],
      proposal: {
        ...proposal,
        permissions: [],
        conflictsRemoved: [],
        rules: [modified.ruleId],
        items: [dtRule],
      },
      changedPages: { D01: [7] },
      changes: [
        modified,
        rejected,
        { ...modified, ruleId: "FLU.SEASON", action: "keep", reason: "unchanged" },
      ],
      llm: { model: "moonshotai/Kimi-K3", calls: 1, seconds: 4.9, tokens: 20436 },
      llmError: null,
    };

    it.each(["de", "fr"] as const)(
      "shows the updated file, the proposed rule with its old and new quotes, then the signature (%s)",
      async (lang) => {
        const { fetchImpl } = agentReplying(read, undefined, {
          ...scan,
          llmModel: "moonshotai/Kimi-K3",
        });
        show(fetchImpl);
        await check(lang);

        expect(
          await screen.findByText(translate(lang, "kbAgent.pages", { pages: "7" })),
        ).toBeInTheDocument();
        expect(screen.getByText("plan")).toBeInTheDocument();
        expect(screen.queryByText("rsv")).toBeNull();
        // nothing about the model, the tokens or the duration
        expect(screen.queryByText(/Kimi|tokens|Tokens/)).toBeNull();

        const card = screen.getByTestId("kb-suggestion");
        expect(card).toHaveTextContent(translate(lang, "vaccine.dtp_booster"));
        expect(card).not.toHaveTextContent("DTP.BOOST.AGE_AT_DOSE");
        expect(card).toHaveTextContent(translate(lang, "kbAgent.action.modify"));
        expect(card).toHaveTextContent((modified.reason as { de: string; fr: string })[lang]);
        expect(card).not.toHaveTextContent("modifiers"); // no parameter table: the quotes show the change
        expect(within(card).getByText(oldQuote)).toHaveClass("line-through");
        expect(within(card).getByText(newQuote)).toBeInTheDocument();
        expect(card).not.toHaveTextContent("Intervall von 20 Jahren"); // an unchanged quote is not repeated
        expect(card).toHaveTextContent(
          translate(lang, "kbAgent.quoteNew", { doc: "plan", page: 7 }),
        );

        expect(screen.getByText(translate(lang, "kbAgent.kept", { n: 1 }))).toBeInTheDocument();
        expect(heading(lang, "kbAgent.toReview")).toBeInTheDocument();
        expect(screen.getByText(translate(lang, "vaccine.tbe"))).toBeInTheDocument();
        expect(screen.queryByText(/quote not found/)).toBeNull();
        expect(screen.getByText(translate(lang, "kbAgent.change.rejected"))).toBeInTheDocument();

        // its source: the document, its version and the page of the new passage
        const source = within(card).getByTestId("kb-item-source");
        expect(source).toHaveTextContent("Schweizerischer Impfplan 2026 (Stand Februar 2026)");
        expect(source).toHaveTextContent(translate(lang, "kbAgent.pagesShort", { pages: "15, 7" }));

        expect(heading(lang, "kbAgent.signature")).toBeInTheDocument();
        expect(screen.getByTestId("kb-decisions")).toHaveTextContent(
          translate(lang, "kbAgent.decisionCount", { accepted: 0, rejected: 0, open: 1 }),
        );
      },
    );

    it("two changes from two documents: accept one, reject the other, only the accepted one is sent", async () => {
      const { fetchImpl, calls } = agentReplying({
        ...read,
        files: [{ ...plan, status: "modified" }, bulletin, { ...table, status: "modified" }],
        proposal: { ...read.proposal!, items: [nePneumo, dtRule] },
      });
      show(fetchImpl);
      await check("fr");
      const [tableCard, ruleCard] = await screen.findAllByTestId("kb-suggestion");
      fireEvent.click(
        within(ruleCard!).getByRole("button", { name: translate("fr", "kbAgent.accept") }),
      );
      fireEvent.change(screen.getByLabelText(translate("fr", "kbAgent.approver")), {
        target: { value: "Anis" },
      });
      const apply = () =>
        screen.getByRole("button", { name: /Appliquer les changements acceptés/ });
      expect(apply()).toBeDisabled(); // the table row is not decided yet
      fireEvent.click(
        within(tableCard!).getByRole("button", { name: translate("fr", "kbAgent.reject") }),
      );
      expect(screen.getByTestId("kb-decisions")).toHaveTextContent(
        translate("fr", "kbAgent.decisionCount", { accepted: 1, rejected: 1, open: 0 }),
      );
      expect(screen.getByText(translate("fr", "kbAgent.rejectedNote"))).toBeInTheDocument();
      fireEvent.click(apply());
      await screen.findByRole("status");
      expect(calls.find((c) => c.url.endsWith("/apply"))?.body).toEqual({
        id: "2026-12-05-agent",
        by: "Anis",
        accepted: ["rule:DTP.BOOST.AGE_AT_DOSE"],
      });
    });

    it("for a document that is not a source, shows only the passages found on its pages", async () => {
      const { fetchImpl } = agentReplying({
        ...base,
        verdict: "review_needed",
        files: [
          plan,
          bulletin,
          table,
          { ...plan, file: "01_Official_documents/new.pdf", sourceId: null, status: "new" },
        ],
        newFiles: ["01_Official_documents/new.pdf"],
        impacts: [
          {
            file: "01_Official_documents/new.pdf",
            ruleId: "DTP.BOOST.AGE_AT_DOSE",
            page: 7,
            quote: "alle 5 Jahre empfohlen.",
            reason: "dT every 5 years",
            verified: true,
          },
          {
            file: "01_Official_documents/new.pdf",
            ruleId: "TBE.BOOSTER",
            page: 22,
            quote: "invented passage",
            reason: "invented",
            verified: false,
          },
        ],
        llm: { model: "moonshotai/Kimi-K3", calls: 2, seconds: 30, tokens: 9000 },
      });
      show(fetchImpl);
      await check("fr");
      const impacts = await screen.findByTestId("kb-impacts");
      expect(impacts).toHaveTextContent(translate("fr", "kbAgent.impacts"));
      expect(impacts).toHaveTextContent(translate("fr", "kbAgent.impact.verified", { page: 7 }));
      expect(impacts).toHaveTextContent("alle 5 Jahre empfohlen.");
      expect(screen.queryByText("invented passage")).toBeNull();
      expect(impacts).toHaveTextContent(translate("fr", "vaccine.dtp_booster"));
      expect(
        screen.getByText(translate("fr", "kbAgent.newFile", { file: "new" })),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: translate("fr", "kbAgent.apply") })).toBeNull();
    });
  });
});
