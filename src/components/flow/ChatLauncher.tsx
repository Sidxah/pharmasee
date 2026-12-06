import { useRef, useState } from "react";
import { useT } from "@/i18n/ui";
import { pill } from "./classes";

/** What the page answers to a question typed in the box: a sentence to show, already in the screen language. */
export type ChatReply = { kind: "updated" | "not_understood" | "missing" | "scan_failed" } | { kind: "refusal"; lines: string[] };

interface Props {
  /** The page parses the question, fills the facts it names and evaluates again. The box writes no answer. */
  onAsk: (text: string) => Promise<ChatReply>;
  /** Photos of a booklet: the page reads them and opens the review. Resolves to false when the reading failed. */
  onFiles: (files: File[]) => Promise<boolean>;
}

/** Round icon that opens the question box. A question only fills the form; the answer stays the engine's. */
export function ChatLauncher({ onAsk, onFiles }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<ChatReply | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  async function send() {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setReply(null);
    try {
      const next = await onAsk(question);
      setReply(next);
      if (next.kind === "updated") setText("");
    } catch {
      setReply({ kind: "not_understood" });
    } finally {
      setBusy(false);
    }
  }

  async function read(files: File[]) {
    if (files.length === 0 || busy) return;
    setBusy(true);
    setReply(null);
    try {
      if (!(await onFiles(files))) setReply({ kind: "scan_failed" });
    } catch {
      setReply({ kind: "scan_failed" });
    } finally {
      setBusy(false);
    }
  }

  const status = busy ? t("v3.chatWorking")
    : reply === null || reply.kind === "refusal" ? ""
    : reply.kind === "updated" ? t("v3.chatUpdated")
    : reply.kind === "missing" ? t("v3.chatMissing")
    : reply.kind === "scan_failed" ? t("v3.chatScanFailed")
    : t("v3.chatNotUnderstood");

  return (
    <div className="pointer-events-none sticky bottom-5 mt-1 flex flex-col items-end gap-3">
      {open && (
        <form
          data-chat
          className="v3-float v3-chat-in pointer-events-auto flex w-full flex-col gap-[14px] rounded-[18px] border border-border bg-card pb-3 pl-[18px] pr-[14px] pt-4"
          onSubmit={(event) => { event.preventDefault(); void send(); }}
        >
          {reply?.kind === "refusal" && (
            <div data-chat-refusal role="status" className="flex flex-col gap-1 text-[14px] text-foreground">
              {reply.lines.map((line, i) => <p key={i} className="m-0">{line}</p>)}
            </div>
          )}
          <input
            autoFocus
            aria-label={t("v3.chatPlaceholder")}
            placeholder={t("v3.chatPlaceholder")}
            className="v3-ctl w-full border-0 bg-transparent p-0 text-[16px] text-foreground outline-none placeholder:text-faint"
            value={text}
            disabled={busy}
            onChange={(event) => { setText(event.target.value); setReply(null); }}
          />
          <div className="flex items-center gap-2">
            <input
              ref={picker}
              type="file"
              accept="image/*"
              multiple
              hidden
              data-chat-files
              onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void read(files); }}
            />
            <button type="button" className={`${pill} pl-[10px]`} disabled={busy} onClick={() => picker.current?.click()}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M8 3 V13 M3 8 H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              {t("v3.chatAddBooklet")}
            </button>
            <span role="status" data-chat-status className="min-w-0 flex-1 text-right text-[13px] text-muted-foreground">{status}</span>
            <button type="submit" disabled={busy} aria-label={t("v3.chatSend")} className="v3-ctl flex size-9 flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-primary text-primary-foreground">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M8 13 V3 M4 7 L8 3 L12 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        </form>
      )}
      <button
        type="button"
        aria-label={t("v3.chat")}
        title={t("v3.chat")}
        aria-expanded={open}
        className="v3-ctl v3-fab pointer-events-auto flex size-12 cursor-pointer items-center justify-center rounded-full border-0 bg-primary text-primary-foreground"
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><path d="M4.5 4.5 L13.5 13.5 M13.5 4.5 L4.5 13.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        ) : (
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22"><path d="M4 4.5 H18 V15 H10 L6 18.5 V15 H4 Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
        )}
      </button>
    </div>
  );
}
