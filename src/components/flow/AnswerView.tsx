import { useState } from "react";
import { Link } from "@tanstack/react-router";
import type { PatientIdentity, RecordedAnswers } from "@/components/app/AppState";
import { useAppState } from "@/components/app/AppState";
import { permissionMeta, statusMeta } from "@/components/verdict/meta";
import { groupVerdicts } from "@/components/verdict/presentation";
import { useT } from "@/i18n/ui";
import type { BookletReview, ConsultationResult, FollowUpQuestion, VaccineId } from "@/lib/contracts";
import { render } from "@/lib/engine";
import { ChatLauncher, type ChatReply } from "./ChatLauncher";
import { card, primaryBtn } from "./classes";
import type { ContentsItem } from "./ContentsRail";
import { SideColumn } from "./SideColumn";
import { SourceList } from "./SourceLine";
import { StatusList } from "./StatusList";
import { VerdictBlock } from "./VerdictBlock";

interface Props {
  result: ConsultationResult;
  review: BookletReview | null;
  identity: PatientIdentity;
  questions: FollowUpQuestion[];
  answers: RecordedAnswers;
  exampleVaccines: VaccineId[];
  /** False when the patient sheet would be empty: the link is then not shown. */
  canExplain: boolean;
  onEdit: () => void;
  onAsk: (text: string) => Promise<ChatReply>;
  onFiles: (files: File[]) => Promise<boolean>;
}

/** The answer: patient box and contents on the left, the engine's result on the right. Renders, never decides. */
export function AnswerView({ result, review, identity, questions, answers, exampleVaccines, canExplain, onEdit, onAsk, onFiles }: Props) {
  const t = useT();
  const { lang } = useAppState();
  const [openRow, setOpenRow] = useState<VaccineId | null>(null);
  // A list of rows when a booklet was read or when no vaccine was asked for; full blocks for the vaccines asked for.
  const asList = review !== null || !result.verdicts.some((verdict) => verdict.requested);
  const shown = asList ? result.verdicts : groupVerdicts(result.verdicts).requested;
  const sameDay = !asList ? result.coadministration : null;
  const contents: ContentsItem[] = [
    ...(sameDay ? [{ id: "same-day", label: t("v3.sameDay"), sub: null, token: null }] : []),
    ...shown.map((verdict) => ({
      id: `v-${verdict.vaccine}`,
      label: t(`vaccine.${verdict.vaccine}`),
      sub: t(statusMeta[verdict.status].key),
      token: permissionMeta[verdict.permission].token,
    })),
  ];
  return (
    <div data-answer className="mx-auto flex w-full max-w-[1080px] flex-1 items-stretch gap-8 px-6 pb-6 pt-8">
      <SideColumn
        input={result.input}
        review={review}
        identity={identity}
        questions={questions}
        answers={answers}
        contents={contents}
        onEdit={onEdit}
        onGo={(id) => { if (asList) setOpenRow(id.slice(2) as VaccineId); }}
      />
      <div className="flex min-w-0 flex-[0_1_760px] flex-col gap-5">
        <div className={`${card} ${asList ? "p-[20px_24px_20px]" : "px-6 pb-5 pt-1"}`}>
          {sameDay && (
            <div id="same-day" data-same-day className="scroll-mt-6 pb-5 pt-[18px]">
              <p className="text-[14px] text-muted-foreground">{t("v3.sameDay")}</p>
              <p className="mb-[14px] mt-1 text-[19px] font-semibold leading-[1.35]">{render(sameDay.reason, lang)}</p>
              {sameDay.citations.length > 0 && <SourceList citations={sameDay.citations} />}
            </div>
          )}
          {asList ? (
            <StatusList verdicts={shown} followUps={result.followUps} referenceDate={result.referenceDate} exampleVaccines={exampleVaccines} open={openRow} onOpen={setOpenRow} />
          ) : (
            shown.map((verdict, i) => (
              <div key={verdict.vaccine} id={`v-${verdict.vaccine}`} className={`scroll-mt-6 py-[22px] ${sameDay || i > 0 ? "border-t border-border" : ""}`}>
                <VerdictBlock verdict={verdict} followUps={result.followUps} example={exampleVaccines.includes(verdict.vaccine)} />
              </div>
            ))
          )}
          {result.generalWarnings.length > 0 && (
            <div className="border-t border-border pt-4 text-[13.5px] text-muted-foreground">
              {result.generalWarnings.map((warning, i) => <p key={i}>{render(warning, lang)}</p>)}
            </div>
          )}
          {canExplain && (
            <div className="mt-4 flex gap-[10px]">
              <Link to="/explain" className={primaryBtn}>{t("result.explain")}</Link>
            </div>
          )}
        </div>
        <ChatLauncher onAsk={onAsk} onFiles={onFiles} />
      </div>
    </div>
  );
}
