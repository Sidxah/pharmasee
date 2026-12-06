/** Shared class strings of the V3 screens (values taken from docs/design/v3). Display only. */
export const card = "rounded-[16px] border border-border bg-card";
export const rowLabel = "pt-px text-[14px] text-muted-foreground";
export const fieldLabel = "mb-[6px] block text-[13px] text-muted-foreground";
export const field =
  "h-11 w-full rounded-[12px] border border-border bg-card px-[14px] text-[15.5px] text-foreground placeholder:text-faint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const textBtn =
  "v3-ctl cursor-pointer border-0 bg-transparent p-0 text-[14px] font-medium text-foreground underline decoration-faint underline-offset-[3px]";
export const pill =
  "v3-ctl inline-flex h-9 cursor-pointer items-center gap-[6px] rounded-full border border-border bg-card px-[14px] text-[14px] font-medium text-foreground";
export const primaryBtn =
  "v3-ctl inline-flex h-11 cursor-pointer items-center gap-[10px] rounded-[12px] border-0 bg-primary px-5 text-[15px] font-semibold text-primary-foreground no-underline disabled:cursor-default disabled:opacity-30";
export const secondaryBtn =
  "v3-ctl inline-flex h-11 cursor-pointer items-center gap-[10px] rounded-[12px] border border-border bg-card px-5 text-[15px] font-semibold text-foreground no-underline disabled:cursor-default disabled:opacity-30";
export const smallDark =
  "v3-ctl h-8 cursor-pointer rounded-full border-0 bg-primary px-3 text-[13px] font-semibold text-primary-foreground";
export const smallLight =
  "v3-ctl h-8 cursor-pointer rounded-full border border-border bg-card px-3 text-[13px] font-medium text-foreground";

/** Yes / No / Not known pills, and the vaccine toggles of the form. */
export function seg(on: boolean): string {
  return (
    "v3-ctl h-9 cursor-pointer rounded-full border px-[14px] text-[14px] font-medium " +
    (on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground")
  );
}
