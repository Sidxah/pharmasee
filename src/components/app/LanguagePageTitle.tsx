import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useAppState } from "./AppState";
import { translate, type UiKey } from "@/i18n/ui";
import { patientLanguage, vaccineId } from "@/components/patient/presentation";

const pageKeys: Record<string, UiKey> = {
  "/": "page.home", "/consultation": "page.consultation", "/result": "page.result",
  "/booklet": "page.booklet", "/explain": "page.explain", "/how-it-works": "page.howItWorks",
  "/kb-agent": "page.kbAgent",
};

/** Route heads remain SSR metadata; the in-memory UI language updates the browser title. */
export function LanguagePageTitle() {
  const { lang } = useAppState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchLang = useRouterState({ select: (s) => s.location.search['lang'] });
  useEffect(() => {
    // The patient view owns its local language; the anonymous page follows its URL.
    if (pathname === "/explain") return;
    const key = pathname.startsWith("/info/") ? "page.info" : pageKeys[pathname];
    if (!key) return;
    const effectiveLang = pathname.startsWith("/info/") ? patientLanguage(searchLang) : lang;
    const vaccine = pathname.startsWith("/info/") ? vaccineId(pathname.slice("/info/".length)) : null;
    const title = `${translate(effectiveLang, vaccine ? `vaccine.${vaccine}` : key)} | ${translate(effectiveLang, "app.name")}`;
    const sync = () => { if (document.title !== title) document.title = title; };
    // HeadContent can commit its initial route title after this effect, including
    // on language-context updates. Observe that writer rather than racing it.
    const observer = new MutationObserver(sync);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    sync();
    return () => observer.disconnect();
  }, [pathname, lang, searchLang]);
  return null;
}
