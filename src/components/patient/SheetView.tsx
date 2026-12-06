import { formatDateCH } from "@/i18n/display";
import type { SheetModel } from "./sheetModel";

/** The patient sheet on screen: large text, one section per vaccine. Renders the SheetModel, nothing else. */
export function SheetView({ model }: { model: SheetModel }) {
  return (
    <div data-sheet lang={model.lang} className="min-w-0">
      <h1 className="m-0 mb-6 text-[40px] leading-[1.2]">{model.title}</h1>
      {model.evaluatedOn && <p className="patient-print-heading">{model.evaluatedOn}</p>}
      {model.sections.map((section) => (
        <section key={section.vaccine} id={`s-${section.vaccine}`} aria-label={section.title} className="sheet-section scroll-mt-6 border-t border-border pb-8 pt-9">
          <div className="mb-5 flex flex-wrap items-baseline gap-3">
            <h2 className="m-0 font-heading text-[30px] font-medium leading-[1.25]">{section.title}</h2>
            {section.draft && <span className="patient-draft-mark text-[13px] text-faint">{model.labels.draft}</span>}
          </div>
          {section.blocks.map((block) => (
            <div key={block.key} data-block={block.key} className="mb-5 break-inside-avoid">
              <p className="text-[17px] text-muted-foreground">{block.label}</p>
              <p className="mt-1 whitespace-pre-wrap text-[22px] leading-[1.45]">{block.text}</p>
              {block.key === "next" && section.nextDoseDate && (
                <time dateTime={section.nextDoseDate} className="mt-1 block text-[22px] font-semibold tabular-nums">{formatDateCH(section.nextDoseDate)}</time>
              )}
            </div>
          ))}
          {!section.blocks.some((block) => block.key === "next") && section.nextDoseDate && (
            <div className="mb-5 break-inside-avoid">
              <p className="text-[17px] text-muted-foreground">{model.labels.nextDose}</p>
              <time dateTime={section.nextDoseDate} className="mt-1 block text-[22px] font-semibold tabular-nums">{formatDateCH(section.nextDoseDate)}</time>
            </div>
          )}
          {section.forYou && (
            <div data-for-you className="mb-5 break-inside-avoid">
              <p className="text-[17px] text-muted-foreground">{model.labels.forYou}</p>
              <p className="mt-1 text-[22px] font-semibold leading-[1.45]">{section.forYou}</p>
            </div>
          )}
          {section.sources.length > 0 && (
            <p className="text-[13px] text-muted-foreground">{model.labels.sources} : {section.sources.join(" ; ")}</p>
          )}
        </section>
      ))}
      <p className="border-t border-border pt-4 text-[14px] text-muted-foreground">{model.general}</p>
    </div>
  );
}
