import { Link, useNavigate } from "@tanstack/react-router";
import { CANTON_CODES, type CantonCode } from "@/lib/contracts";
import { useAppState } from "./AppState";
import { useT } from "@/i18n/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const textLink = "v3-ctl cursor-pointer border-0 bg-transparent p-0 text-[14px] font-medium text-foreground underline decoration-faint underline-offset-[3px]";

function Divider() {
  return <span aria-hidden="true" className="mx-[6px] h-[18px] w-px flex-none bg-border" />;
}

/** Shell header: product name, pharmacy canton, language, new patient. No question bar (the form comes first). */
export function AppHeader() {
  const t = useT();
  const { lang, setLang, pharmacyCanton, setPharmacyCanton, resetAll } = useAppState();
  const navigate = useNavigate();

  return (
    <header className="app-header-bar flex min-h-14 flex-none flex-wrap items-center gap-[10px] border-b border-border bg-background px-7">
      <Link to="/" className="flex items-center gap-[10px] text-foreground no-underline">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
          <path d="M4 12.5 L9.5 18 L20 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-[16px] font-semibold tracking-[-0.01em]">{t("app.name")}</span>
      </Link>
      <span className="flex-1" />
      <span className="text-[14px] text-muted-foreground">{t("v3.pharmacy")}</span>
      <Select value={pharmacyCanton ?? ""} onValueChange={(value) => setPharmacyCanton(value as CantonCode)}>
        <SelectTrigger id="pharmacy-canton" aria-label={t("header.canton")} className="v3-ctl h-9 w-auto gap-2 rounded-full border-border bg-card px-[14px] text-[14px] font-medium text-foreground">
          <SelectValue placeholder={t("header.canton.none")} />
        </SelectTrigger>
        <SelectContent>
          {CANTON_CODES.map((code) => (
            <SelectItem key={code} value={code} className="text-[14px]">{t(`canton.${code}`)} ({code})</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Divider />
      <div role="group" aria-label={t("header.lang")} className="flex items-center gap-[10px]">
        {(["de", "fr"] as const).map((code) => (
          <button
            key={code}
            type="button"
            aria-pressed={lang === code}
            onClick={() => setLang(code)}
            className={`v3-ctl cursor-pointer border-0 bg-transparent p-0 text-[14px] uppercase ${lang === code ? "font-semibold text-foreground" : "text-faint"}`}
          >
            {code}
          </button>
        ))}
      </div>
      <Divider />
      <Link to="/how-it-works" className="header-how text-[14px] text-muted-foreground no-underline">{t("nav.howItWorks")}</Link>
      <Divider />
      <button
        type="button"
        className={textLink}
        onClick={() => {
          resetAll();
          void navigate({ to: "/" });
        }}
      >
        {t("v3.newPatient")}
      </button>
    </header>
  );
}
