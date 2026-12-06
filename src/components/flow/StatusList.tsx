import { statusMeta } from "@/components/verdict/meta";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import type { FollowUpQuestion, VaccineId, VaccineVerdict } from "@/lib/contracts";
import { VerdictBlock, WhereLabel } from "./VerdictBlock";

interface Props {
  verdicts: VaccineVerdict[];
  followUps: FollowUpQuestion[];
  referenceDate: string;
  exampleVaccines: VaccineId[];
  /** Open row, held by the parent so the contents can open a row. */
  open: VaccineId | null;
  onOpen: (vaccine: VaccineId | null) => void;
}

/** Booklet answer: one row per vaccine (name · status · where), details open in place. */
export function StatusList({ verdicts, followUps, referenceDate, exampleVaccines, open, onOpen }: Props) {
  const t = useT();
  return (
    <div>
      <div className="flex items-baseline gap-3 pb-[14px]">
        <h2 className="m-0 font-heading text-[18px] font-medium">{t("v3.statusTitle")}</h2>
        <span className="text-[14px] text-muted-foreground">{t("v3.asOf", { date: formatDateCH(referenceDate) })}</span>
      </div>
      {verdicts.map((verdict) => {
        const isOpen = open === verdict.vaccine;
        return (
          <div key={verdict.vaccine} id={`v-${verdict.vaccine}`} data-row={verdict.vaccine} className="scroll-mt-6 border-t border-border">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => onOpen(isOpen ? null : verdict.vaccine)}
              className="v3-ctl grid w-full cursor-pointer grid-cols-[300px_minmax(0,1fr)_232px_14px] items-center gap-3 border-0 bg-transparent px-0 py-[15px] text-left text-[15.5px] text-foreground"
            >
              <span className="font-semibold">
                {t(`vaccine.${verdict.vaccine}`)}
                {exampleVaccines.includes(verdict.vaccine) && <span className="ml-2 text-[12.5px] font-normal text-faint">{t("v3.example")}</span>}
              </span>
              <span data-status={verdict.status}>{t(statusMeta[verdict.status].key)}</span>
              <WhereLabel verdict={verdict} strong={false} />
              <span aria-hidden="true" className="text-[13px] text-faint">{isOpen ? "▴" : "▾"}</span>
            </button>
            {isOpen && (
              <div className="pb-[22px] pt-[6px]">
                <VerdictBlock verdict={verdict} followUps={followUps} variant="detail" example={exampleVaccines.includes(verdict.vaccine)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
