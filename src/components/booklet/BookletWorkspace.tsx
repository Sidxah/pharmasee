import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Camera, Upload, ScanLine, AlertTriangle, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppState } from "@/components/app/AppState";
import { useT, type UiKey } from "@/i18n/ui";
import { formatDateCH } from "@/i18n/display";
import { CANTON_CODES, type BookletReview, type InterpretedBookletEntry } from "@/lib/contracts";
import { bookletReadBudgetMs, getDemoBooklets, readBooklet, evaluateBooklet, newPatientInput } from "@/lib/engine";
import { EntryRow } from "./EntryRow";
import { confirmHighConfidence, isOther, orderedEntries, pendingEntries, updateEntry } from "./review";

export const bookletOperations = { getDemoBooklets, readBooklet, evaluateBooklet, newPatientInput };

export function BookletWorkspace({ operations = bookletOperations }: { operations?: typeof bookletOperations }) {
  const t = useT();
  const navigate = useNavigate();
  const { bookletReview: review, setBookletReview, pharmacyCanton, setPatientInput, setResult, setFollowUpQuestions } = useAppState();
  const [demos] = useState(() => operations.getDemoBooklets());
  const [files, setFiles] = useState<File[]>([]);
  const [thumbnails, setThumbnails] = useState<string[]>([]);
  const [step, setStep] = useState<"capture" | "reading" | "failed" | "review">(review ? "review" : "capture");
  const [computeFailed, setComputeFailed] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const demoSection = useRef<HTMLElement>(null);
  const request = useRef(0);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setThumbnails(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);
  useEffect(() => () => { request.current += 1; if (timeout.current !== null) clearTimeout(timeout.current); }, []);
  function cancel() {
    request.current += 1;
    if (timeout.current !== null) clearTimeout(timeout.current);
    setStep("capture");
  }
  async function read() {
    const id = ++request.current;
    setStep("reading");
    if (timeout.current !== null) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => { if (request.current === id) { request.current += 1; setStep("failed"); } }, bookletReadBudgetMs(files.length));
    try {
      const next = await operations.readBooklet(files);
      if (request.current !== id) return;
      if (timeout.current !== null) clearTimeout(timeout.current);
      if (next.reading.status === "timeout" || next.reading.status === "error") { setStep("failed"); return; }
      setBookletReview(next);
      setStep("review");
    } catch {
      if (request.current !== id) return;
      if (timeout.current !== null) clearTimeout(timeout.current);
      setStep("failed");
    }
  }
  function chooseDemo(next: BookletReview) { cancel(); setBookletReview(structuredClone(next)); setFiles([]); setComputeFailed(false); setStep("review"); }
  function addFiles(selected: FileList | null) {
    if (!selected) return;
    setFiles((previous) => [...previous, ...Array.from(selected).filter((file) => file.type.startsWith("image/"))]);
  }
  function apply(id: string, patch: Pick<InterpretedBookletEntry, "confirmation" | "correction">) {
    if (!review) return;
    setBookletReview(updateEntry(review, id, patch));
    setComputeFailed(false);
  }
  function compute() {
    if (!review || pendingEntries(review).length > 0) return;
    const input = { ...operations.newPatientInput(), birthDate: review.birthDate, pharmacyCanton: pharmacyCanton ?? review.reading.cantonInferred, fromBookletId: review.reading.bookletId };
    try {
      const result = operations.evaluateBooklet(review, input);
      setBookletReview(review);
      setPatientInput(input);
      setResult(result);
      setFollowUpQuestions(result.followUps);
      void navigate({ to: "/result" });
    } catch { setComputeFailed(true); }
  }
  const headers: UiKey[] = ["booklet.col.crop", "booklet.col.raw", "booklet.col.interpreted", "booklet.col.confidence", "booklet.col.action"];
  function table(entries: InterpretedBookletEntry[], label: string) {
    return <div role="table" aria-label={label} className="booklet-table"><div role="row" className="booklet-table-head">{headers.map((key) => <div key={key} role="columnheader">{t(key)}</div>)}</div>{orderedEntries(entries).map((entry) => <EntryRow key={entry.line.id} entry={entry} images={review?.reading.images ?? []} onUpdate={(patch) => apply(entry.line.id, patch)} />)}</div>;
  }
  const pending = review ? pendingEntries(review) : [];
  const pendingLabel = t("booklet.pending", { entries: pending.map((entry) => entry.line.id).join(", ") });
  return <section className="mx-auto w-full max-w-[1200px] px-4 py-6 lg:px-6">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h1>{t("booklet.title")}</h1>{step === "review" && <Button variant="outline" onClick={() => { cancel(); setBookletReview(null); setFiles([]); }}>{t("booklet.restart")}</Button>}</div>
    {(step === "capture" || step === "failed") && <>
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => camera.current?.click()}><Camera aria-hidden="true" />{t("booklet.photo")}</Button><Button variant="outline" onClick={() => upload.current?.click()}><Upload aria-hidden="true" />{t("booklet.upload")}</Button></div>
      <input ref={camera} type="file" className="hidden" aria-label={t("booklet.photo")} accept="image/*" capture="environment" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
      <input ref={upload} type="file" className="hidden" aria-label={t("booklet.upload")} accept="image/*" multiple onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
      {files.length > 0 && <div className="my-4 flex flex-wrap gap-3">{thumbnails.map((url, index) => <div key={url} className="relative w-32"><img src={url} alt={t("booklet.image", { n: index + 1 })} className="h-32 w-32 rounded-md border object-cover" /><Button variant="outline" size="icon" className="absolute right-1 top-1" aria-label={t("common.remove", { label: t("booklet.image", { n: index + 1 }) })} onClick={() => setFiles((previous) => previous.filter((_, i) => i !== index))}><X aria-hidden="true" /></Button></div>)}</div>}
      <Button className="my-4" disabled={files.length === 0} onClick={() => { void read(); }}><ScanLine aria-hidden="true" />{t("booklet.read")}</Button>
      {step === "failed" && <div role="alert" className="mb-4 border-y py-4"><p className="mb-3 flex items-center gap-2"><AlertTriangle className="size-4" aria-hidden="true" />{t("booklet.failed")}</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { void read(); }}>{t("common.retry")}</Button><Button variant="outline" onClick={() => demoSection.current?.scrollIntoView({ behavior: "auto", block: "start" })}>{t("booklet.useDemo")}</Button><Button asChild variant="outline"><Link to="/consultation" onClick={() => setBookletReview(null)}>{t("booklet.consultationOnly")}</Link></Button></div></div>}
      <section ref={demoSection} className="border-t py-4"><h2 className="mb-3">{t("booklet.demo")}</h2><div className="grid gap-3 sm:grid-cols-2">{demos.map((demo) => <Button key={demo.reading.bookletId} variant="outline" className="h-auto min-h-24 justify-start whitespace-normal p-3 text-left" onClick={() => chooseDemo(demo)}><ScanLine aria-hidden="true" /><span>{t("booklet.demoCard", { id: demo.reading.bookletId, canton: demo.reading.cantonInferred ? t(`canton.${demo.reading.cantonInferred}`) : "—", n: demo.entries.length })}</span></Button>)}</div></section>
    </>}
    {step === "reading" && <div className="my-4 rounded-md border p-4" aria-live="polite"><h2 className="mb-3 flex items-center gap-2"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("booklet.reading")}</h2><div role="progressbar" aria-label={t("booklet.reading")} className="booklet-progress mb-4 h-1 overflow-hidden bg-border"><div className="h-full w-1/3 bg-primary" /></div><Button variant="outline" onClick={cancel}>{t("common.cancel")}</Button></div>}
    {step === "review" && review && <>
      {review.reading.model.provider === "none" && <Badge variant="outline" className="mb-3">{t("booklet.mock")}</Badge>}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-y py-3"><div><p className="text-sm text-muted-foreground">{t("booklet.birthDateRead")}</p><p className="font-mono">{review.reading.header.birthDateRaw ?? "—"} → {formatDateCH(review.birthDate) || "—"}</p></div><div className="w-full max-w-72"><label className="text-sm" id="booklet-canton-label">{t("booklet.canton")}</label><Select value={review.reading.cantonInferred ?? "none"} onValueChange={(value) => { const canton = CANTON_CODES.find((code) => code === value) ?? null; setBookletReview({ ...review, reading: { ...review.reading, cantonInferred: canton } }); }}><SelectTrigger aria-labelledby="booklet-canton-label"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">{t("header.canton.none")}</SelectItem>{CANTON_CODES.map((code) => <SelectItem key={code} value={code}>{code} · {t(`canton.${code}`)}</SelectItem>)}</SelectContent></Select>{review.reading.cantonInferred && <span className="text-xs text-muted-foreground">{t("booklet.fromPostcode")}</span>}</div></div>
      {review.reading.status === "partial" && <p role="alert" className="mb-3 flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{t("booklet.partial")}</p>}
      <div className="mb-4 space-y-2">{review.reading.sectionsNotPhotographed.map((section) => <p key={`missing-${section}`} className="border-l-2 border-primary pl-3">{t("booklet.notPhotographed", { section: t(`section.${section}`) })}</p>)}{review.reading.sectionsEmpty.map((section) => <p key={`empty-${section}`} className="border-l-2 pl-3 text-muted-foreground">{t("booklet.sectionEmpty", { section: t(`section.${section}`) })}</p>)}</div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2>{t("booklet.review")}</h2><Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => setBookletReview(confirmHighConfidence(review))}>{t("booklet.confirmHigh")}</Button></div>
      {table(review.entries.filter((entry) => !isOther(entry)), t("booklet.review"))}
      {review.entries.some(isOther) && <section className="mt-6"><h2 className="mb-3">{t("booklet.others")}</h2>{table(review.entries.filter(isOther), t("booklet.others"))}</section>}
      {computeFailed && <p role="alert" className="my-3">{t("consult.evaluateFailed")}</p>}
      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background py-3">{pending.length > 0 ? <p id="booklet-pending" className="max-w-2xl text-sm">{pendingLabel}</p> : <span />}<span tabIndex={pending.length > 0 ? 0 : undefined} title={pending.length > 0 ? pendingLabel : undefined}><Button disabled={pending.length > 0} aria-describedby={pending.length > 0 ? "booklet-pending" : undefined} onClick={compute}>{t("booklet.compute")}</Button></span></div>
    </>}
    <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">{t("booklet.privacy")}</p>
  </section>;
}