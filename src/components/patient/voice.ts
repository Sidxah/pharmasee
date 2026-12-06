import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { translate } from "@/i18n/ui";
import type { MandatoryLang, VaccineId } from "@/lib/contracts";
import { readAloud } from "@/lib/engine";

/** What a read-aloud button asks for: vaccine ids and a language, never a text (the server speaks the stored one). */
export type ReadAloud = (vaccines: VaccineId[], lang: MandatoryLang) => void;
export type VoiceState = "idle" | "loading" | "playing";

/**
 * Read-aloud of the patient explainer. One audio at a time: a second press stops it. When the audio
 * cannot be had (no key on the server, network, the browser refuses to play), a toast says so and the
 * sheet stays as it is.
 */
export function useReadAloud(): { state: VoiceState; toggle: ReadAloud; stop: () => void } {
  const [state, setState] = useState<VoiceState>("idle");
  const current = useRef<VoiceState>("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const ticket = useRef(0);

  const set = useCallback((next: VoiceState) => { current.current = next; setState(next); }, []);
  const stop = useCallback(() => {
    ticket.current += 1; // an answer still on its way is ignored
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    set("idle");
  }, [set]);
  useEffect(() => stop, [stop]);

  const toggle = useCallback<ReadAloud>((vaccines, lang) => {
    if (current.current !== "idle") { stop(); return; }
    const mine = ++ticket.current;
    const unavailable = () => { stop(); toast(translate(lang, "patient.voiceUnavailable")); };
    set("loading");
    void readAloud(vaccines, lang).then((result) => {
      if (ticket.current !== mine) return;
      if (!result.ok) { unavailable(); return; }
      url.current = URL.createObjectURL(result.audio);
      const element = new Audio(url.current);
      element.onended = () => { if (ticket.current === mine) stop(); };
      element.onerror = () => { if (ticket.current === mine) unavailable(); };
      audio.current = element;
      set("playing");
      element.play().catch(() => { if (ticket.current === mine) unavailable(); });
    });
  }, [set, stop]);

  return { state, toggle, stop };
}
