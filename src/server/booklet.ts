import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { BookletReading, ReadBookletRequest } from "@/lib/contracts";
import { readBookletImage, type ModelSetting } from "./booklet-read";

/**
 * Booklet reader entry point (T06, D6): one photo per call, the client runs pages in parallel.
 * NEBIUS_MODEL transcribes; NEBIUS_MODEL_CHECK (optional) re-reads the same photo, every disagreement
 * becomes a warning. Nothing is logged or stored: name and address go back to the browser memory only (D20).
 */

// Reasoning setting per model id, as measured in D6. A model missing here gets no extra parameter.
export const MODEL_SETTINGS: Record<string, Record<string, unknown>> = {
  "moonshotai/Kimi-K3": { reasoning_effort: "low" },
  "thinkingmachines/Inkling-2-Small": { reasoning_effort: "none" },
};

const MAX_BASE64_CHARS = 14_000_000; // about 10 MB of photo; the pack photos are under 1 MB

export const readBookletRequestSchema = z
  .object({
    images: z
      .array(
        z
          .object({
            name: z.string().max(200),
            mimeType: z.enum(["image/jpeg", "image/png"]),
            dataBase64: z.string().min(1).max(MAX_BASE64_CHARS).regex(/^[A-Za-z0-9+/]+={0,2}$/),
          })
          .strict(),
      )
      .length(1, "one page per call"),
  })
  .strict();

const settingOf = (model: string | undefined): ModelSetting => ({
  model: model || undefined,
  extraBody: model ? MODEL_SETTINGS[model] : undefined,
});

/** Reads one booklet photo. Throws only on an invalid request; a model failure returns status timeout/error, no lines. */
export async function readOnePage(req: ReadBookletRequest, env: Record<string, string | undefined> = process.env): Promise<BookletReading> {
  const image = readBookletRequestSchema.parse(req).images[0]!;
  const check = env["NEBIUS_MODEL_CHECK"];
  const { reading } = await readBookletImage(image, {
    ...settingOf(env["NEBIUS_MODEL"]),
    check: check ? settingOf(check) : undefined,
  });
  return reading;
}

export const readBookletPage = createServerFn({ method: "POST" })
  .validator(readBookletRequestSchema)
  .handler(({ data }) => readOnePage(data));
