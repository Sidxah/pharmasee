import { useEffect, useState } from "react";
import type { SheetModel } from "./sheetModel";

export type SheetPdfState = { status: "idle" | "loading" | "failed" } | { status: "ready"; url: string };

/**
 * Builds the PDF of a sheet in the browser and returns an object URL for it. The PDF library is a
 * separate chunk, loaded only here. Nothing is sent anywhere.
 */
export function useSheetPdf(model: SheetModel | null): SheetPdfState {
  const [state, setState] = useState<SheetPdfState>({ status: "idle" });
  const key = model && model.sections.length > 0 ? JSON.stringify(model) : null;
  useEffect(() => {
    if (key === null || typeof URL.createObjectURL !== "function") { setState({ status: "idle" }); return; }
    let active = true;
    let url: string | null = null;
    setState({ status: "loading" });
    import("./SheetPdf")
      .then(({ sheetPdfBlob }) => sheetPdfBlob(JSON.parse(key) as SheetModel))
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setState({ status: "ready", url });
      })
      .catch(() => { if (active) setState({ status: "failed" }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [key]);
  return state;
}
