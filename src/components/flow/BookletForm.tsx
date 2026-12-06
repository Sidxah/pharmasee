import { useState } from "react";
import type { PatientIdentity, RecordedAnswers } from "@/components/app/AppState";
import { useAppState } from "@/components/app/AppState";
import { CorrectionDialog } from "@/components/booklet/CorrectionDialog";
import { birthDateDoubts, confirmAllPending, confirmBirthDate, pendingCount, updateEntry } from "@/components/booklet/review";
import { validBirthDate } from "@/components/consultation/facts";
import { formatDateCH } from "@/i18n/display";
import { useT } from "@/i18n/ui";
import type { BookletReview, FollowUpQuestion, InterpretedBookletEntry } from "@/lib/contracts";
import { render } from "@/lib/engine";
import { card, field, fieldLabel, primaryBtn, smallDark, smallLight, textBtn } from "./classes";
import { Questions } from "./Questions";
import { SexChoice } from "./SexChoice";

interface Props {
  review: BookletReview;
  onReview: (next: BookletReview) => void;
  identity: PatientIdentity;
  onIdentity: (next: PatientIdentity) => void;
  questions: FollowUpQuestion[];
  answers: RecordedAnswers;
  onAnswer: (question: FollowUpQuestion, value: string | number | null) => void;
  failed: boolean;
  onScanAgain: () => void;
  onSubmit: () => void;
}

function PageIcon() {
  return (
    <svg aria-hidden="true" width="14" height="16" viewBox="0 0 14 16">
      <path d="M2 1 H9 L12 4 V15 H2 Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

const COLUMNS = "grid grid-cols-[104px_280px_minmax(0,1fr)_170px] items-center gap-3";

/** What was read from the booklet, shown for confirmation. Data entry only: the engine interprets. */
export function BookletForm({ review, onReview, identity, onIdentity, questions, answers, onAnswer, failed, onScanAgain, onSubmit }: Props) {
  const t = useT();
  const { lang } = useAppState();
  const [correcting, setCorrecting] = useState<InterpretedBookletEntry | null>(null);
  const [birthText, setBirthText] = useState(formatDateCH(review.birthDate) || (review.reading.header.birthDateRaw ?? ""));
  const pending = pendingCount(review);
  const birthDoubts = birthDateDoubts(review);
  const header = review.reading.header;
  const birthInvalid = birthText.trim() !== "" && validBirthDate(birthText) === null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {review.reading.images.map((_, i) => (
          <span key={i} className="inline-flex h-10 items-center gap-2 rounded-[12px] bg-soft px-[14px] text-[14px] font-medium">
            <span className="text-muted-foreground"><PageIcon /></span>{t("v3.photo", { n: i + 1 })}
          </span>
        ))}
        <span className="flex-1" />
        <button type="button" className={textBtn} onClick={onScanAgain}>{t("v3.scanAgain")}</button>
      </div>

      <div id="booklet-patient" data-booklet-recap className={`${card} scroll-mt-6 px-6 pb-[22px] pt-5`}>
        <div className="mb-3 flex items-baseline gap-[10px]">
          <p className="text-[15px] font-semibold">{t("v3.patient")}</p>
          <span className="text-[13px] text-faint">{t("v3.readFromBooklet")}</span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3">
          <label className="min-w-0">
            <span className={fieldLabel}>{t("v3.nameAsWritten")}</span>
            <input
              className={field}
              autoComplete="off"
              placeholder={t("v3.notRead")}
              value={identity.lastName}
              onChange={(event) => onIdentity({ ...identity, lastName: event.target.value })}
            />
          </label>
          <label className="min-w-0">
            <span className={fieldLabel}>{t("v3.birthDate")}</span>
            <input
              className={field}
              autoComplete="off"
              aria-invalid={birthInvalid}
              placeholder={t("v3.notRead")}
              value={birthText}
              onChange={(event) => {
                const next = event.target.value;
                setBirthText(next);
                const iso = validBirthDate(next);
                // Retyping the date is the pharmacist's answer to its warning.
                if (iso !== review.birthDate) onReview(confirmBirthDate({ ...review, birthDate: iso }));
              }}
            />
            {birthDoubts.length > 0 && (
              <span className="mt-[6px] flex items-center gap-2">
                <span className="min-w-0 flex-1 text-[13.5px] text-destructive">
                  {[...new Set(birthDoubts.map((w) => t(`warning.reason.${w.reason}`, { field: t("warning.field.birthDate") })))].join(" · ")}
                </span>
                <button type="button" className={smallDark} onClick={() => onReview(confirmBirthDate(review))}>{t("booklet.confirm")}</button>
              </span>
            )}
          </label>
          <div className="min-w-0">
            <span className={fieldLabel}>{t("v3.addressAsWritten")}</span>
            <p className={`${field} flex items-center overflow-hidden whitespace-nowrap`}>
              {header.addressRaw ?? header.postcodeRaw ?? <span className="text-faint">{t("v3.notRead")}</span>}
            </p>
          </div>
          <SexChoice value={identity.sex} onChange={(sex) => onIdentity({ ...identity, sex })} />
        </div>
      </div>

      <div id="booklet-entries" className={`${card} scroll-mt-6 px-6 pb-[10px] pt-5`}>
        <div className="mb-[14px] flex flex-wrap items-baseline gap-3">
          <h2 className="m-0 font-heading text-[18px] font-medium">{t("v3.entriesTitle")}</h2>
          <span className="text-[14px] text-muted-foreground">{t("v3.entries", { n: review.entries.length })}</span>
          {review.reading.status === "partial" && <span className="text-[13.5px] text-destructive">{t("v3.partialReading")}</span>}
          {pending > 1 && (
            <button type="button" className={`${smallLight} ml-auto`} onClick={() => onReview(confirmAllPending(review))}>
              {t("v3.confirmAll", { n: pending })}
            </button>
          )}
        </div>
        <div className={`${COLUMNS} pb-2 text-[13px] text-faint`}>
          <span>{t("v3.col.date")}</span><span>{t("v3.col.vaccine")}</span><span>{t("v3.col.written")}</span><span />
        </div>
        {review.entries.map((entry) => {
          const current = entry.correction ?? entry;
          const todo = entry.needsPharmacistConfirmation && entry.confirmation === "pending";
          const product = entry.line.productRaw ?? "";
          const note = entry.line.doseNoteRaw && !product.includes(entry.line.doseNoteRaw) ? entry.line.doseNoteRaw : null;
          const written = [product, note].filter(Boolean).join(" · ");
          return (
            <div key={entry.line.id} data-entry={entry.line.id} className="border-t border-hair py-[11px]">
              <div className={`${COLUMNS} text-[15px]`}>
                <span className="tabular-nums">{formatDateCH(current.dateIso) || entry.line.dateRaw || "–"}</span>
                <span className="font-medium">
                  {entry.confirmation === "unreadable" ? t("booklet.unreadable") : current.vaccine ? t(`vaccine.${current.vaccine}`) : t("v3.otherEntry")}
                </span>
                <span className="text-muted-foreground">{written ? `“${written}”` : "–"}</span>
                <span className="flex items-center justify-end gap-[6px]">
                  {todo ? (
                    <>
                      <button type="button" className={smallDark} onClick={() => onReview(updateEntry(review, entry.line.id, { confirmation: "confirmed", correction: entry.correction }))}>
                        {t("booklet.confirm")}
                      </button>
                      <button type="button" className={smallLight} onClick={() => setCorrecting(entry)}>{t("booklet.correct")}</button>
                    </>
                  ) : (
                    <>
                      {entry.confirmation !== "pending" && (
                        <span className="text-[13px] text-status-ok">{t(entry.confirmation === "corrected" ? "v3.corrected" : entry.confirmation === "unreadable" ? "booklet.unreadable" : "booklet.confirmed")}</span>
                      )}
                      <button type="button" className={`${textBtn} text-[13px] font-normal text-muted-foreground`} onClick={() => setCorrecting(entry)}>{t("booklet.correct")}</button>
                    </>
                  )}
                </span>
              </div>
              {/* the issues (mock booklets) already say the reason in full: no second line repeating it */}
              {todo && entry.issues.length === 0 && (
                <p className="ml-[116px] mt-[6px] text-[13.5px] text-destructive">
                  {entry.warnings.length > 0
                    ? [...new Set(entry.warnings.map((w) => t(`warning.reason.${w.reason}`, { field: t(`warning.field.${w.field}`) })))].join(" · ")
                    : t("warning.incomplete")}
                </p>
              )}
              {todo && entry.issues.map((issue, i) => (
                <p key={i} className="ml-[116px] mt-[6px] text-[13.5px] text-destructive">{render(issue, lang)}</p>
              ))}
            </div>
          );
        })}
      </div>

      {questions.length > 0 && (
        <div id="booklet-questions" className={`${card} scroll-mt-6 px-6 pb-[6px] pt-5`}>
          <Questions questions={questions} answers={answers} onAnswer={onAnswer} />
        </div>
      )}

      <div className="flex items-center gap-3">
        <p role="status" className={`text-[14px] ${failed ? "text-destructive" : "text-muted-foreground"}`}>
          {failed ? t("consult.evaluateFailed") : pending === 1 ? t("v3.toConfirm1") : pending > 1 ? t("v3.toConfirmN", { n: pending }) : ""}
        </p>
        <span className="flex-1" />
        <button type="button" className={primaryBtn} disabled={pending > 0} onClick={onSubmit}>{t("v3.showStatus")}</button>
      </div>

      {correcting && (
        <CorrectionDialog
          entry={correcting}
          onClose={() => setCorrecting(null)}
          onSave={(patch) => { onReview(updateEntry(review, correcting.line.id, patch)); setCorrecting(null); }}
        />
      )}
    </>
  );
}
