import { useRef } from "react";
import { useT } from "@/i18n/ui";
import { card, primaryBtn, secondaryBtn } from "./classes";

interface Props {
  state: "idle" | "reading" | "failed";
  /** True once the pharmacist chose to fill in the form by hand: the button is then not shown. */
  formOpen: boolean;
  onOpenForm: () => void;
  onFiles: (files: File[]) => void;
}

function CameraIcon() {
  return (
    <svg aria-hidden="true" width="18" height="16" viewBox="0 0 18 16">
      <path d="M2 4 H5.2 L6.4 2 H11.6 L12.8 4 H16 V14 H2 Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="9" cy="8.8" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function FormIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <rect x="2" y="1.75" width="12" height="12.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 5.5 H11 M5 8 H11 M5 10.5 H8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The two ways in: "Scan the booklet" (a photo or a file fills in the form; the reading itself happens
 * behind the facade) or "Fill in the form" by hand. The form is shown only after that second button.
 */
export function ScanZone({ state, formOpen, onOpenForm, onFiles }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`${card} px-[18px] py-4`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex flex-none flex-wrap items-center gap-[10px]">
          <button type="button" className={`${primaryBtn} flex-none`} disabled={state === "reading"} onClick={() => input.current?.click()}>
            <CameraIcon />{t("v3.scan")}
          </button>
          {!formOpen && (
            <button type="button" className={`${secondaryBtn} flex-none`} disabled={state === "reading"} onClick={onOpenForm}>
              <FormIcon />{t("v3.fillForm")}
            </button>
          )}
        </div>
        <span role="status" className="text-[14px] text-muted-foreground">
          {state === "reading" ? t("booklet.reading") : state === "failed" ? <span className="text-destructive">{t("booklet.failed")}</span> : null}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label={t("v3.scan")}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length > 0) onFiles(files);
          }}
        />
      </div>
    </div>
  );
}
