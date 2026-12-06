/**
 * Purity of the engine and of the answer templates: no network call, no environment access, no clock.
 * The patterns are built from parts so that this file itself stays clean for the same check run
 * from the shell (see the B3 control in docs/case/FABLE_KICKOFF.md).
 */
import { describe, expect, it } from "vitest";

const engineSources = import.meta.glob("./**/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const i18nSources = import.meta.glob("../i18n/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const isProductionFile = (path: string) => !path.endsWith(".test.ts") && !path.includes("__fixtures__") && !path.endsWith(".d.ts");

const forbidden = [
  new RegExp(["fetch", "\\("].join("")),
  new RegExp(["process", "env"].join("\\.")),
  new RegExp(["import", "meta", "env"].join("\\.")),
];
const clock = [new RegExp(["new Date", "\\("].join("")), new RegExp(["Date", "now"].join("\\.")), new RegExp(["Math", "random"].join("\\."))];

/** Code without comments (block comments, JSDoc and line comments). */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("purity", () => {
  it("finds the engine and template files", () => {
    expect(Object.keys(engineSources).filter(isProductionFile).length).toBeGreaterThan(15);
    expect(Object.keys(i18nSources).filter(isProductionFile).length).toBeGreaterThanOrEqual(3);
  });

  it("has no network call and no environment access in src/engine and src/i18n (tests included)", () => {
    for (const [path, source] of Object.entries({ ...engineSources, ...i18nSources })) {
      for (const pattern of forbidden) expect(pattern.test(source), `${path} matches ${pattern}`).toBe(false);
    }
  });

  it("never reads a clock or a random number in the engine", () => {
    for (const [path, source] of Object.entries(engineSources).filter(([path]) => isProductionFile(path))) {
      for (const pattern of clock) expect(pattern.test(code(source)), `${path} matches ${pattern}`).toBe(false);
    }
  });

  it("has no number of two digits or more in the engine code outside the calendar arithmetic", () => {
    // Medical numbers (ages, intervals, dates) live in rule rows. dates.ts holds calendar constants only.
    const offenders: string[] = [];
    for (const [path, source] of Object.entries(engineSources).filter(([path]) => isProductionFile(path))) {
      if (path.endsWith("/dates.ts")) continue;
      const withoutStrings = code(source).replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`|\/\^[^\n]*?\$\/(?=[.;,) ])/g, '""');
      const found = withoutStrings.match(/(?<![\w.])\d{2,}(?![\w])/g);
      if (found) offenders.push(`${path}: ${found.join(", ")}`);
    }
    expect(offenders).toEqual([]);
  });
});
