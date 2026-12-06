/**
 * MOCK DATA: sources and citations used by the mocks.
 *
 * Every PDF quote below was checked on 05.12.2026 against the page it cites (text extraction +
 * visual read of the page): it is a CONTIGUOUS passage of that page, with line-break hyphenation
 * removed. Table rows are cited cell by cell (never two cells joined). Typos are kept as printed
 * (D01 p43: "inaktivierten Lebendimpfstoffen").
 * Source metadata is copied from 04_Sources_metadata.xlsx (sheet Sources).
 * These rows are NOT reviewed rules: the real knowledge base is built by pipeline 1.
 */
import type { Citation, DocId, Source } from "@/lib/contracts";
import { mockCantonSources } from "./cantonal-rows";

const METADATA_FILE = "04_Sources_metadata.xlsx";
const TABLE_FILE = "02_Cantonal_table.xlsx";
const RETRIEVED_ON = "2026-12-02";

function metadataSource(
  row: number,
  fields: Pick<
    Source,
    | "id"
    | "title"
    | "publisher"
    | "type"
    | "language"
    | "dateVersionRaw"
    | "versionDate"
    | "file"
    | "url"
    | "usedFor"
  >,
): Source {
  return {
    ...fields,
    sha256: null,
    retrievedOn: RETRIEVED_ON,
    origin: "metadata",
    provenance: { file: METADATA_FILE, sheet: "Sources", row, page: null },
  };
}

function cantonSource(canton: "NE" | "ZH"): Source {
  const meta = mockCantonSources[canton];
  if (!meta) throw new Error(`mock: no cantonal source for ${canton}`);
  const [day = "", month = "", year = ""] = meta.dateRaw.split(".");
  return {
    id: `CANTON_${canton}`,
    title: meta.title,
    publisher: null,
    type: null,
    language: null,
    dateVersionRaw: meta.dateRaw,
    versionDate: `${year}-${month}-${day}`,
    file: null,
    sha256: null,
    url: meta.url,
    usedFor: null,
    retrievedOn: null,
    origin: "synthesized_from_cantons_sheet",
    provenance: { file: TABLE_FILE, sheet: "Cantons", row: meta.row, page: null },
  };
}

export const mockSources: Source[] = [
  metadataSource(2, {
    id: "D01",
    title: "Schweizerischer Impfplan 2026",
    publisher: "BAG / EKIF",
    type: "Official recommendation (PDF, 50 p.)",
    language: "DE",
    dateVersionRaw: "Stand Februar 2026",
    versionDate: "2026-02",
    file: "01_Official_documents/BAG_Schweizerischer_Impfplan_2026_DE.pdf",
    url: "https://www.bag.admin.ch/dam/de/sd-web/Oj0BSN-w-Ggs/Schweizerischer%20Impfplan_2026_DE_Web_final%20(3).pdf",
    usedFor:
      "Reference for every recommendation: who should get which vaccine, when, how many doses, boosters, catch-up rules.",
  }),
  metadataSource(3, {
    id: "D02",
    title: "Referenzdokument Prophylaktische Impfungen (KLV Art. 12a)",
    publisher: "BAG",
    type: "Legal reference document (PDF, 21 p.)",
    language: "DE",
    dateVersionRaw: "Version of 01.01.2027 (replaces version of 01.07.2026)",
    versionDate: "2027-01-01",
    file: "01_Official_documents/BAG_KLV_Art12a_Referenzdokument_Impfungen_2027-01-01.pdf",
    url: "https://www.bag.admin.ch/dam/de/sd-web/i47oc0NkmKhD/KLV_Art.%2012a_Referenzdokument%20Prophylaktische%20Impfungen%20vom%201.%20Januar%202027.pdf",
    usedFor:
      "Which vaccinations are covered by basic insurance (OKP) from 1 January 2027, including vaccinations in pharmacies, and when a medical order is needed.",
  }),
  metadataSource(4, {
    id: "D03",
    title:
      "Kommentar zu den Änderungen der KLV vom 9. Juni 2026 per 1. Juli 2026 und 1. Januar 2027 (AS 2026 336)",
    publisher: "BAG",
    type: "Explanatory commentary (PDF, 7 p.)",
    language: "DE",
    dateVersionRaw: "Amendment of 09.06.2026, published 24.06.2026",
    versionDate: "2026-06-24",
    file: "01_Official_documents/BAG_Kommentar_KLV_Aenderungen_2026-07-01_2027-01-01.pdf",
    url: "https://www.bag.admin.ch/dam/it/sd-web/hB7uwEMylr2J/Kommentar%20zu%20den%20%C3%84nderungen%20der%20KLV%20per%201.7.2026%20und%201.1.2027.pdf",
    usedFor:
      "Explains the reform: pharmacists vaccinating people 16+ at OKP cost, co-payment, exceptions that still need a medical order.",
  }),
  metadataSource(5, {
    id: "D04",
    title: "Erlaubte Impfungen in der Apotheke nach Kantonen",
    publisher: "pharmaSuisse",
    type: "Industry overview (PDF, 1 p.)",
    language: "DE",
    dateVersionRaw: "Stand 11.11.2026",
    versionDate: "2026-11-11",
    file: "01_Official_documents/pharmaSuisse_Erlaubte_Impfungen_Apotheke_Kantone_2026-11-11.pdf",
    url: "https://pharmasuisse.org/system/files/media/documents/2026-11/261111_Erlaubte%20Impfungen%20in%20der%20Apotheke%20nach%20Kantonen.pdf",
    usedFor:
      "Overview of which vaccines pharmacies may give in each canton. Second source for the cantonal table.",
  }),
  metadataSource(6, {
    id: "D05",
    title:
      "Empfehlungen zur Impfung und Immunisierung gegen das Respiratorische Synzytial-Virus (RSV), Update 2026 (BAG Bulletin 2026, 1, 36–88)",
    publisher: "BAG / EKIF",
    type: "Official bulletin (web page saved as PDF, 12 p.)",
    language: "DE",
    dateVersionRaw: "Published 29.09.2026",
    versionDate: "2026-09-29",
    file: "01_Official_documents/BAG_Bulletin_2026_RSV_Impfempfehlung.pdf",
    url: "https://www.bag.admin.ch/de/bag-bulletin-2026-1-36",
    usedFor:
      "RSV recommendation for older adults and risk groups, and reimbursement status (not reimbursed for non-pregnant persons for now).",
  }),
  metadataSource(7, {
    id: "T01",
    title: "Cantonal table: vaccinations allowed in pharmacies (8 vaccines × 26 cantons)",
    publisher: "START Global, based on cantonal law and pharmaSuisse",
    type: "Data table (Excel)",
    language: "EN",
    dateVersionRaw: "Freeze date 02.12.2026",
    versionDate: "2026-12-02",
    file: TABLE_FILE,
    url: null, // the metadata cell is not a URL: "Cantonal sources listed per row in sheet 'Rules'"
    usedFor:
      "Which of the 8 case vaccines a pharmacy may give in each canton, minimum age, conditions, source per row. Cantonal text prevails over pharmaSuisse.",
  }),
  metadataSource(21, {
    id: "L02",
    title: "Swissmedicinfo – product information",
    publisher: "Swissmedic / HCI",
    type: "Database",
    language: "DE/FR/IT",
    dateVersionRaw: "Live",
    versionDate: null,
    file: null,
    url: "https://www.swissmedicinfo.ch",
    usedFor: "Official product information (SmPC, patient leaflet) per vaccine brand.",
  }),
  cantonSource("NE"),
  cantonSource("ZH"),
];

export function mockSource(id: DocId): Source {
  const found = mockSources.find((source) => source.id === id);
  if (!found) throw new Error(`mock: unknown source ${id}`);
  return found;
}

/** A verbatim passage of one PDF page. */
function pdf(
  docId: "D01" | "D02" | "D03" | "D05",
  page: number,
  section: string | null,
  quote: string,
): Citation {
  const source = mockSource(docId);
  return {
    docId,
    title: source.title,
    page,
    section,
    quote,
    quoteLang: "de",
    version: source.dateVersionRaw,
    date: source.versionDate,
    url: source.url,
    provenance: null,
  };
}

/** One cell of the Rules sheet of the cantonal table (the quote equals the cell text). */
export function tableCell(row: number, column: string, quote: string): Citation {
  const source = mockSource("T01");
  return {
    docId: "T01",
    title: source.title,
    page: null,
    section: column,
    quote,
    quoteLang: "en",
    version: source.dateVersionRaw,
    date: source.versionDate,
    url: null,
    provenance: { file: TABLE_FILE, sheet: "Rules", row, page: null },
  };
}

/** Verified passages (ids follow docs/case/LOVABLE_PROMPTS.md annex B.2). Each entry is a list of citations. */
export const Q = {
  // Influenza
  fluSeason: [
    pdf(
      "D01",
      25,
      null,
      "Impfung jährlich wiederholen, vorzugsweise zwischen Mitte Oktober und dem Beginn der Grippewelle.",
    ),
  ],
  fluPrivate: [
    pdf(
      "D01",
      25,
      null,
      "Die Grippeimpfung kann auch für alle Personen in Betracht gezogen werden, die ihr Risiko für eine Grippe aus privaten und / oder beruflichen Gründen vermindern möchten.",
    ),
  ],
  fluOkp65: [
    pdf("D02", 6, "4.6", "Personen ab 65 Jahren"),
    pdf("D02", 6, "4.6", "1 Dosis jährlich zur Abdeckung der Grippesaison"),
  ],
  // COVID-19
  covInterval: [
    pdf(
      "D01",
      30,
      null,
      "Minimalabstand von 6 Monaten zur letzten Impfung oder bestätigten Covid-19-Infektion",
    ),
  ],
  covOkp65: [
    pdf("D02", 17, "4.16", "Personen ab 65 Jahren"),
    pdf("D02", 17, "4.16", "1 Dosis im Herbst/Winter"),
  ],
  // Diphtheria-tetanus
  dtInterval: [
    pdf(
      "D01",
      7,
      "Fussnote 13",
      "Zwischen 25 – 64 Jahren werden dT-Auffrischimpfungen im Intervall von 20 Jahren empfohlen, ab 65 Jahren im Intervall von 10 Jahren. Dabei bestimmt das Alter bei Verabreichung einer Auffrischimpfung das Intervall zur nächsten Auffrischimpfung.",
    ),
  ],
  dtNoCatchUp: [
    pdf(
      "D01",
      19,
      "Fussnote 5",
      "Das Nachholen von in der Vergangenheit nicht erfolgten Auffrischimpfungen ist nicht erforderlich.",
    ),
  ],
  dtOkp65: [
    pdf("D02", 4, "4.1", "Personen ab 65 Jahren: Auffrischimpfung"),
    pdf("D02", 4, "4.1", "1 Dosis alle 10 Jahre (nach letzter Dosis)"),
  ],
  dtOkp25: [
    pdf("D02", 4, "4.1", "Alter 25–64 Jahre: Auffrischimpfung"),
    pdf("D02", 4, "4.1", "1 Dosis alle 20 Jahre (nach letzter Dosis)"),
  ],
  tetD02: [
    pdf(
      "D02",
      4,
      "4.1",
      "Tetanus-Prophylaxe bei Verletzungen: Auffrischimpfung gemäss klinischer Indikation",
    ),
    pdf("D02", 4, "4.1", "1 Dosis nach ärztlicher Anordnung"),
  ],
  tetD03: [
    pdf(
      "D03",
      4,
      "2.1",
      "Ausnahme: Die Tetanus-Prophylaxe nach Verletzungen bei Personen mit vollständiger Grundimmunisierung kann ohne ärztliche Anordnung von Apothekerinnen und Apotheker zulasten OKP durchgeführt werden",
    ),
  ],
  // Herpes zoster
  hzOkp65: [
    pdf("D02", 19, "4.17", "Personen ab 65 Jahren"),
    pdf("D02", 19, "4.17", "2 Dosen im Abstand von 2 Monaten"),
  ],
  hzOkp50Immunodeficiency: [
    pdf(
      "D02",
      19,
      "4.17",
      "Personen ab 50 Jahren mit einer aktuellen oder zukünftigen (insbesondere zellulären) Immunschwäche",
    ),
  ],
  hzSubunit: [
    pdf(
      "D02",
      19,
      "4.17",
      "Kostenübernahme nur bei Verwendung des adjuvantierten Subunit-Impfstoffs",
    ),
  ],
  hzCoadmin: [
    pdf(
      "D01",
      43,
      "5a",
      "Die Impfung gegen Herpes Zoster mit dem adjuvantierten Subunit-Impfstoff kann gleichzeitig mit anderen inaktivierten Lebendimpfstoffen verabreicht werden, möglichst an unterschiedlichen Körperstellen.",
    ),
  ],
  // Coadministration
  coadmin: [
    pdf(
      "D01",
      43,
      "5a",
      "Die gleichzeitige Verabreichung verschiedener Impfstoffe in einem bestimmten Alter ist aus immunologischer Sicht ohne signifikante Erhöhung der Nebenwirkungsrate möglich.",
    ),
  ],
  coadminSites: [
    pdf(
      "D01",
      43,
      "5a",
      "Die verschiedenen Impfstoffe, welche nicht schon als kombinierte Produkte verfügbar sind, müssen an verschiedenen Stellen appliziert und dürfen keinesfalls gemischt werden.",
    ),
  ],
  // TBE
  tbeArea: [
    pdf(
      "D01",
      22,
      "3.1 a",
      "Die ganze Schweiz, mit Ausnahme des Kantons Tessin, gilt als FSME-Risikogebiet",
    ),
  ],
  tbeBoost: [pdf("D01", 22, "3.1 a", "Eine Auffrischimpfung wird alle 10 Jahre empfohlen.")],
  // Pneumococcal
  pcvOkp65: [
    pdf("D02", 10, "4.8", "Personen ab 65 Jahren"),
    pdf(
      "D02",
      10,
      "4.8",
      "Einmalig 1 Dosis eines möglichst hochvalenten konjugierten PCV-Pneumokokken-Erwachsenen-Impfstoffs",
    ),
  ],
  // RSV
  rsvNoOkp: [
    pdf(
      "D02",
      21,
      "4.20",
      "Keine Kostenübernahme der RSV-Impfung für erwachsene Personen - unabhängig vom Alter und von Risikofaktoren - ausser für schwangere Personen in der 32 0/7–36 0/7 Schwangerschaftswoche",
    ),
  ],
  rsvDose: [
    pdf(
      "D05",
      6,
      null,
      "Eine einzelne Dosis mit einem zugelassenen Impfstoff gegen RSV, präferentiell vor oder zu Beginn einer RSV-Welle.",
    ),
  ],
  rsv65to74HighRisk: [
    pdf(
      "D05",
      6,
      null,
      "Als Risikogruppenimpfung für Personen zwischen 65 und 74 Jahren mit einem hohen Risiko für eine schwere RSV-Erkrankung.",
    ),
  ],
  // Reform (D03)
  minAge16: [
    pdf(
      "D03",
      3,
      "2.1",
      "Für die Kostenübernahme gilt das Mindestalter der Versicherten von 16 Jahren.",
    ),
  ],
  pharmacyWithoutOrder: [
    pdf(
      "D03",
      3,
      "2.1",
      "Dies betrifft zum Beispiel die Impfung gegen Grippe, Covid-19, FSME oder Herpes Zoster und diverse Auffrischimpfungen.",
    ),
  ],
  medicalOrderSituations: [
    pdf(
      "D03",
      3,
      "2.1",
      "In bestimmten Situationen übernimmt die OKP die Kosten für Impfungen durch Apothekerinnen und Apotheker nur auf ärztliche Anordnung.",
    ),
    pdf("D03", 3, "2.1", "Versicherte mit Immunschwäche"),
  ],
  inForce2027: [pdf("D03", 4, "2.1", "Diese Änderung tritt per 1. Januar 2027 in Kraft.")],
} satisfies Record<string, Citation[]>;
