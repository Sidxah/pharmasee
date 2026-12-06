/** Tri-state logic of rule functions: -1 undefined, 0 false, 1 true (T04). */
import { describe, expect, it } from "vitest";

import { triOf } from "@/lib/contracts";
import { triAnd, triOr } from "./conditions";

describe("tri-state rule logic", () => {
  it("AND with one undefined and no false is undefined", () => {
    expect(triAnd([1, -1, 1])).toBe(-1);
  });
  it("AND with one false is false, even next to an undefined", () => {
    expect(triAnd([1, -1, 0])).toBe(0);
  });
  it("AND of only true values, or of nothing, is true", () => {
    expect(triAnd([1, 1])).toBe(1);
    expect(triAnd([])).toBe(1);
  });
  it("OR with one true is true, even next to an undefined", () => {
    expect(triOr([0, -1, 1])).toBe(1);
  });
  it("OR with an undefined and no true is undefined; only false values, or nothing, is false", () => {
    expect(triOr([0, -1])).toBe(-1);
    expect(triOr([0, 0])).toBe(0);
    expect(triOr([])).toBe(0);
  });
  it("maps the pharmacist's yes / no / unknown answers", () => {
    expect(triOf("yes")).toBe(1);
    expect(triOf("no")).toBe(0);
    expect(triOf("unknown")).toBe(-1);
  });
});
