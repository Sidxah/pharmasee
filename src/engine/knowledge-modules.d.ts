/**
 * The two JSON files the facade loads lazily (dynamic import, so that they stay out of the first
 * bundle). They are typed `unknown` on purpose: the shape is checked by the zod schema
 * (src/knowledge/schema.ts) in the tests and by `bun run kb:check`, not inferred from 500 kB of JSON.
 */
declare module "@/knowledge/knowledge.json" {
  const value: unknown;
  export default value;
}

declare module "@/engine/__fixtures__/kb.min.json" {
  const value: unknown;
  export default value;
}
