/**
 * smoke-booklet.ts: reads one booklet photo with the shipped server code and prints the lines.
 *   bun run scripts/smoke-booklet.ts <photo.jpg> [<photo2.jpg> ...]   (photos read in parallel, like the app)
 * Laptop only: the photo goes to Nebius and nowhere else. Name and address are never printed.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { readOnePage } from "../src/server/booklet";

const files = process.argv.slice(2);
if (files.length === 0) throw new Error("usage: bun run scripts/smoke-booklet.ts <photo.jpg> ...");

const t0 = Date.now();
const readings = await Promise.all(
  files.map((file) =>
    readOnePage({
      images: [
        {
          name: basename(file),
          mimeType: file.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
          dataBase64: readFileSync(file).toString("base64"),
        },
      ],
    }),
  ),
);
for (const r of readings) {
  console.log(`\n${r.images[0]}: status ${r.status}, ${r.lines.length} lines, model ${r.model.model ?? "none"}${r.model.fallbackUsed ? ` (fallback: ${r.model.error})` : ""}`);
  console.log(`  birth date ${r.header.birthDateRaw ?? "-"}, postcode ${r.header.postcodeRaw ?? "-"}, header warnings ${r.headerWarnings.map((w) => `${w.field}:${w.reason}`).join(" ") || "none"}`);
  for (const l of r.lines) {
    const warn = l.fieldWarnings.map((w) => `${w.field}:${w.reason}`).join(" ");
    console.log(`  ${l.id.padEnd(12)} ${l.sectionType.padEnd(12)} ${(l.dateRaw ?? "-").padEnd(12)} ${l.productRaw ?? "-"}${warn ? `   [${warn}]` : ""}`);
  }
}
console.log(`\n${files.length} photo(s) in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${readings.reduce((s, r) => s + r.lines.length, 0)} lines`);
