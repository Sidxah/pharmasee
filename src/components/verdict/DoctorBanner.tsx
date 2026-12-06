import { Stethoscope } from "lucide-react";
import { useAppState } from "@/components/app/AppState";
import { useT } from "@/i18n/ui";
import { render } from "@/lib/engine";
import type { VaccineVerdict } from "@/lib/contracts";
import { permissionMeta } from "./meta";
import { CitationChip } from "./CitationChip";

export function DoctorBanner({ verdict }: { verdict: VaccineVerdict }) {
  const t = useT();
  const { lang } = useAppState();
  if (!verdict.needsDoctor) return null;
  return <div className="border-l-2 border-doctor pl-3" data-doctor-banner>
    <h3 className="flex items-center gap-2 text-sm font-semibold text-doctor"><Stethoscope className="size-4 shrink-0" aria-hidden="true" />{t(permissionMeta[verdict.permission].key)}</h3>
    <ul className="mt-2 space-y-2">{verdict.doctorReasons.map((item, i) => <li key={i} className="space-y-2 text-sm"><p>{render(item.reason, lang)}</p>{item.citation && <CitationChip citation={item.citation} />}</li>)}</ul>
  </div>;
}
