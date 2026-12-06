import { useAppState } from "@/components/app/AppState";
import { useT } from "@/i18n/ui";
import type { CalculationStep } from "@/lib/contracts";
import { passageFor, render } from "@/lib/engine";
import { citationRef } from "./SourceLine";

/** "Show calculation": the engine's steps in order, each with its passage when it has one. */
export function CalculationSteps({ steps }: { steps: CalculationStep[] }) {
  const t = useT();
  const { lang } = useAppState();
  return (
    <ol data-calculation className="m-0 list-none rounded-[12px] bg-soft px-4 py-3">
      {steps.map((step) => {
        const shown = step.citation ? passageFor(step.citation, lang).shown : null;
        return (
        <li key={step.step} data-step={step.step} className="flex gap-3 py-[5px]">
          <span className="w-4 flex-none pt-[2px] text-[13px] text-faint">{step.step}</span>
          <div className="min-w-0">
            <p className={step.isResult ? "text-[15px] font-semibold" : "text-[15px]"}>
              {render(step.text, lang)}
              {step.result === -1 && (
                <span className="font-normal text-muted-foreground"> · {render({ key: "calc.tri", params: { value: -1 } }, lang)}</span>
              )}
            </p>
            {shown && (
              <p className="mt-px text-[13px] text-muted-foreground">
                <span lang={shown.quoteLang}>“{shown.quote}”</span> · {citationRef(shown, t)}
              </p>
            )}
          </div>
        </li>
        );
      })}
    </ol>
  );
}
