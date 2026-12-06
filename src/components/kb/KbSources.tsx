import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import type { Source } from "@/lib/contracts";
import { textBtn } from "@/components/flow/classes";

/** The sources of the knowledge base, as stored: title, publisher, version string, version date, link. */
export function KbSources({ sources }: { sources: Source[] }) {
  const t = useT();
  const missing = <span className="text-faint">{t("v3.notStated")}</span>;
  return (
    <div>
      <p className="mb-3 text-[14px] text-muted-foreground">{t("how.sources.count", { n: sources.length })}</p>
      <div className="overflow-x-auto rounded-[16px] border border-border bg-card">
        <table className="text-[14px]">
          <thead>
            <tr className="text-[13px] text-muted-foreground">
              <th scope="col" className="font-medium">{t("how.sources.id")}</th>
              <th scope="col" className="font-medium">{t("how.sources.name")}</th>
              <th scope="col" className="font-medium">{t("how.sources.versionRaw")}</th>
              <th scope="col" className="font-medium">{t("citation.date")}</th>
              <th scope="col" className="font-medium">{t("how.sources.retrieved")}</th>
              <th scope="col" className="font-medium">{t("how.sources.link")}</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((source) => (
              <tr key={source.id} data-source-row={source.id} className="align-top last:*:border-b-0">
                <th scope="row" className="whitespace-nowrap font-mono text-[13px] font-medium">{source.id}</th>
                <td className="min-w-[240px]">
                  <span className="block">{source.title}</span>
                  {source.publisher && <span className="block text-[13px] text-muted-foreground">{source.publisher}</span>}
                </td>
                <td className="min-w-[160px]">{source.dateVersionRaw || missing}</td>
                <td className="whitespace-nowrap tabular-nums">{source.versionDate ? formatDateCH(source.versionDate) : missing}</td>
                <td className="whitespace-nowrap tabular-nums">{source.retrievedOn ? formatDateCH(source.retrievedOn) : missing}</td>
                <td className="whitespace-nowrap">
                  {source.url ? (
                    <a href={source.url} target="_blank" rel="noopener noreferrer" className={textBtn} aria-label={t("how.sources.open", { id: source.id })}>
                      {t("citation.open")}
                    </a>
                  ) : missing}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
