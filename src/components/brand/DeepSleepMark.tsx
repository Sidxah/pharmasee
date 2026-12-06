import { useT } from "@/i18n/ui";

export function DeepSleepMark({ className = "" }: { className?: string }) {
  const t = useT();
  const name = t("brand.teamName");
  return (
    <svg viewBox="0 0 80 20" role="img" aria-label={name} className={`inline-block h-4 w-16 align-middle font-sans text-foreground ${className}`}>
      <text x="0" y="15" fill="currentColor" fontSize="16" fontWeight="600">
        {name.slice(0, 4)}<tspan className="text-primary" fill="currentColor">{name.slice(4)}</tspan>
      </text>
    </svg>
  );
}