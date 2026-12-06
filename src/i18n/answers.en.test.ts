/**
 * Every sentence has an English text (EN is written, not generated, and falls back to German only
 * if a future key is added without one).
 */
import { describe, expect, it } from "vitest";

import { sentences } from "./answers";

describe("English sentences", () => {
  it("every template key has an English text", () => {
    const missing = Object.entries(sentences)
      .filter(([, sentence]) => typeof sentence.en !== "function")
      .map(([key]) => key);
    expect(missing).toEqual([]);
  });
});
