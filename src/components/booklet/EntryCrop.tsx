import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/i18n/ui";
import type { BookletLine } from "@/lib/contracts";

export function EntryCrop({ line, images }: { line: BookletLine; images: string[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = images[line.imageIndex];
  const box = line.bbox;
  if (box === null) return <span className="text-sm text-muted-foreground">{t("booklet.noCrop")}</span>;
  const unavailable = !src || failedSrc === src || box.w <= 0 || box.h <= 0;
  const imagePosition = { width: `${100 / box.w}%`, height: `${100 / box.h}%`, left: `${-100 * box.x / box.w}%`, top: `${-100 * box.y / box.h}%` };
  function crop(enlarged = false) {
    return <span className={`relative block w-full overflow-hidden ${enlarged ? "h-64" : "h-20"}`}>
      {unavailable ? <span className="flex h-full items-center justify-center whitespace-normal text-sm text-muted-foreground">{t("booklet.cropUnavailable")}</span> : <img
        src={src}
        alt={t("booklet.col.crop")}
        className="absolute block max-w-none"
        style={imagePosition}
        onError={() => { if (src) setFailedSrc(src); }}
      />}
    </span>;
  }
  return <>
    <Button variant="outline" className="block h-auto w-full overflow-hidden p-1" aria-label={t("booklet.enlarge", { id: line.id })} onClick={() => setOpen(true)}>{crop()}</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent aria-describedby={undefined} className="max-w-3xl"><DialogTitle>{t("booklet.col.crop")} · <span className="font-mono">{line.id}</span></DialogTitle>{crop(true)}</DialogContent></Dialog>
  </>;
}