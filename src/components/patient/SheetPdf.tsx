import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, pdf } from "@react-pdf/renderer";
import { formatDateCH } from "@/i18n/display";
import type { SheetModel } from "./sheetModel";

/**
 * The patient sheet as a PDF, in the colours of the application. Loaded on demand, in the browser only.
 * Fonts: the PDF standard fonts (Times for headings, Helvetica for text), so no font file is shipped.
 * Every text comes from the SheetModel.
 */
Font.registerHyphenationCallback((word) => [word]);

const INK = "#1F1E1C";
const MUTED = "#6E6B64";
const FAINT = "#A19D94";
const LINE = "#E8E5DC";
const PAPER = "#FAF9F5";

const styles = StyleSheet.create({
  page: { backgroundColor: PAPER, color: INK, fontFamily: "Helvetica", fontSize: 11.5, lineHeight: 1.45, paddingTop: 44, paddingBottom: 72, paddingHorizontal: 52 },
  brand: { flexDirection: "row", alignItems: "center", marginBottom: 30 },
  brandName: { fontFamily: "Helvetica-Bold", fontSize: 11, marginLeft: 7 },
  brandDate: { marginLeft: "auto", fontSize: 9, color: MUTED },
  title: { fontFamily: "Times-Roman", fontSize: 30, lineHeight: 1.2, marginBottom: 16 },
  section: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 18, paddingBottom: 12 },
  heading: { marginBottom: 10 },
  vaccine: { fontFamily: "Times-Roman", fontSize: 19, lineHeight: 1.25 },
  draft: { fontSize: 8.5, color: FAINT, marginTop: 2 },
  block: { marginBottom: 10 },
  label: { fontSize: 9.5, color: MUTED, marginBottom: 2 },
  date: { fontFamily: "Helvetica-Bold", fontSize: 13, marginTop: 2 },
  forYou: { fontFamily: "Helvetica-Bold", fontSize: 13, lineHeight: 1.4 },
  sources: { fontSize: 8, color: MUTED, marginTop: 2 },
  footerLine: { position: "absolute", left: 52, right: 52, bottom: 46, height: 1, backgroundColor: LINE },
  footerText: { position: "absolute", left: 52, right: 52, bottom: 26, fontSize: 8.5, lineHeight: 1.3, color: MUTED },
});

/** Characters the standard fonts cannot draw are replaced by their nearest plain form (typography only). */
function plain(text: string): string {
  return text.replace(/[   ]/g, " ").replace(/‑/g, "-").replace(/≥/g, ">=").replace(/≤/g, "<=");
}

export function SheetDocument({ model }: { model: SheetModel }) {
  return (
    <Document title={model.title} author={model.appName} language={model.lang}>
      <Page size="A4" style={styles.page}>
        <View style={styles.brand} fixed>
          <Svg width={14} height={14} viewBox="0 0 24 24">
            <Path d="M4 12.5 L9.5 18 L20 6" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <Text style={styles.brandName}>{plain(model.appName)}</Text>
          {model.evaluatedOn && <Text style={styles.brandDate}>{plain(model.evaluatedOn)}</Text>}
        </View>
        <Text style={styles.title}>{plain(model.title)}</Text>
        {model.sections.map((section) => (
          <View key={section.vaccine} style={styles.section}>
            {section.blocks.map((block, i) => (
              <View key={block.key} style={styles.block} wrap={false}>
                {i === 0 && (
                  <View style={styles.heading}>
                    <Text style={styles.vaccine}>{plain(section.title)}</Text>
                    {section.draft && <Text style={styles.draft}>{plain(model.labels.draft)}</Text>}
                  </View>
                )}
                <Text style={styles.label}>{plain(block.label)}</Text>
                <Text>{plain(block.text)}</Text>
                {block.key === "next" && section.nextDoseDate && <Text style={styles.date}>{formatDateCH(section.nextDoseDate)}</Text>}
              </View>
            ))}
            {!section.blocks.some((block) => block.key === "next") && section.nextDoseDate && (
              <View style={styles.block} wrap={false}>
                <Text style={styles.label}>{plain(model.labels.nextDose)}</Text>
                <Text style={styles.date}>{formatDateCH(section.nextDoseDate)}</Text>
              </View>
            )}
            {section.forYou && (
              <View style={styles.block} wrap={false}>
                <Text style={styles.label}>{plain(model.labels.forYou)}</Text>
                <Text style={styles.forYou}>{plain(section.forYou)}</Text>
              </View>
            )}
            {section.sources.length > 0 && (
              <Text style={styles.sources}>{plain(`${model.labels.sources} : ${section.sources.join(" ; ")}`)}</Text>
            )}
          </View>
        ))}
        <View style={styles.footerLine} fixed />
        <Text style={styles.footerText} fixed>{plain(model.general)}</Text>
      </Page>
    </Document>
  );
}

export function sheetPdfBlob(model: SheetModel): Promise<Blob> {
  return pdf(<SheetDocument model={model} />).toBlob();
}
