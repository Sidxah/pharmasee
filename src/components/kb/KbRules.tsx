import { useId, useMemo, useState } from "react";
import { useAppState } from "@/components/app/AppState";
import { card, field, fieldLabel, seg } from "@/components/flow/classes";
import { SourceList } from "@/components/flow/SourceLine";
import { useT } from "@/i18n/ui";
import { VACCINE_IDS, type Rule, type RuleLayer, type RuleType, type VaccineId } from "@/lib/contracts";
import { describeRule, passageFor, render } from "@/lib/engine";
import { searchText, Tag } from "./parts";

type VaccineFilter = VaccineId | "*" | "all";

function distinct<T>(values: T[]): T[] {
  return values.filter((value, i) => values.indexOf(value) === i);
}

/**
 * The rule rows of the knowledge base, filtered by vaccine, type and layer, and searched by text.
 * The sentence of a rule comes from the facade (`describeRule`), its passages from `passageFor`:
 * nothing about a rule is written here. The search reads the sentence, the stored passages and the
 * passages shown in the language of the screen.
 */
export function KbRules({ rules }: { rules: Rule[] }) {
  const t = useT();
  const { lang } = useAppState();
  const ids = useId();
  const [vaccine, setVaccine] = useState<VaccineFilter>("all");
  const [type, setType] = useState<RuleType | "all">("all");
  const [layer, setLayer] = useState<RuleLayer | "all">("all");
  const [query, setQuery] = useState("");

  const vaccineLabel = (id: VaccineId | "*") => (id === "*" ? t("how.rules.allVaccines") : t(`vaccine.${id}`));

  const rows = useMemo(
    () =>
      rules.map((rule) => {
        const sentence = render(describeRule(rule), lang);
        const passages = rule.citations.flatMap((citation) => [citation.quote, passageFor(citation, lang).shown.quote]);
        return { rule, sentence, text: searchText([rule.id, vaccineLabel(rule.vaccine), sentence, ...passages].join(" ")) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rules, lang],
  );
  const types = useMemo(() => distinct(rules.map((rule) => rule.type)), [rules]);
  const layers = useMemo(() => distinct(rules.map((rule) => rule.layer)), [rules]);
  const hasGeneral = rules.some((rule) => rule.vaccine === "*");

  const wanted = searchText(query);
  const shown = rows.filter(
    ({ rule, text }) =>
      (vaccine === "all" || rule.vaccine === vaccine) &&
      (type === "all" || rule.type === type) &&
      (layer === "all" || rule.layer === layer) &&
      (wanted === "" || text.includes(wanted)),
  );

  const vaccineChoices: VaccineFilter[] = ["all", ...(hasGeneral ? (["*"] as const) : []), ...VACCINE_IDS];
  const choiceLabel = (choice: VaccineFilter) =>
    choice === "all" ? t("how.filter.all") : choice === "*" ? t("how.filter.general") : t(`vaccine.${choice}`);

  return (
    <div>
      <div role="group" aria-label={t("how.filter.vaccine")} className="mb-3 flex flex-wrap gap-2">
        {vaccineChoices.map((choice) => (
          <button key={choice} type="button" className={seg(vaccine === choice)} aria-pressed={vaccine === choice} onClick={() => setVaccine(choice)}>
            {choiceLabel(choice)}
          </button>
        ))}
      </div>
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${ids}-type`} className={fieldLabel}>{t("how.filter.type")}</label>
          <select id={`${ids}-type`} className={field} value={type} onChange={(event) => setType(event.target.value as RuleType | "all")}>
            <option value="all">{t("how.filter.allTypes")}</option>
            {types.map((item) => <option key={item} value={item}>{t(`ruleType.${item}`)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-layer`} className={fieldLabel}>{t("how.filter.layer")}</label>
          <select id={`${ids}-layer`} className={field} value={layer} onChange={(event) => setLayer(event.target.value as RuleLayer | "all")}>
            <option value="all">{t("how.filter.allLayers")}</option>
            {layers.map((item) => <option key={item} value={item}>{t(`ruleLayer.${item}`)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${ids}-search`} className={fieldLabel}>{t("how.filter.search")}</label>
          <input
            id={`${ids}-search`}
            type="search"
            className={field}
            value={query}
            placeholder={t("how.filter.searchHint")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <p role="status" data-rule-count className="mb-3 text-[14px] text-muted-foreground">
        {t("how.rules.count", { n: shown.length, total: rules.length })}
      </p>
      {shown.length === 0 ? (
        <p className="text-[15px] text-muted-foreground">{t("how.rules.none")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {shown.map(({ rule, sentence }) => (
            <li key={rule.id} data-rule={rule.id} data-rule-vaccine={rule.vaccine} className={`${card} px-5 py-4`}>
              <div className="mb-[6px] flex flex-wrap items-center gap-x-[10px] gap-y-[6px]">
                <span className="text-[14px] font-semibold">{vaccineLabel(rule.vaccine)}</span>
                <Tag>{t(`ruleType.${rule.type}`)}</Tag>
                <Tag>{t(`ruleLayer.${rule.layer}`)}</Tag>
                <Tag>{t(`reviewStatus.${rule.reviewStatus}`)}</Tag>
              </div>
              <p className="text-[16px] leading-[1.4]">{sentence}</p>
              <p className="mb-3 mt-[2px] font-mono text-[12.5px] text-faint">{rule.id}</p>
              <SourceList citations={rule.citations} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
