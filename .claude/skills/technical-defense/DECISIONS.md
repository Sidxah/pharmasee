# DECISIONS.md: decision log (to fill in live during the hack)

> Rule: **every decision that would earn a "why?" from the jury gets an entry here, at the moment it is made**, with the number that justifies it.
> The final technical defense is assembled from this file. If a number is missing here, it will not appear in the PDF.
> The agents (Claude) also append to it: see the rule in the project's CLAUDE.md.

---

## 0. Case facts (filled in Friday 19:00-20:45)

- **Partner / case**:
- **Persona** (first name, role, situation):
- **Problem in one sentence**:
- **Judging criteria and weights** (copied exactly):
- **Sample questions from the case** (= acceptance tests):
- **Baseline = what the persona does today** (time, errors, tools), with source (partner quote, case brief):
- **The obvious solution everyone will build** (what we do differently):

## 1. Central idea (one sentence)

-

## 2. Decisions

<!-- Copy this block for each decision. Keep the numbering: D1, D2... -->

### D1 — <short title> (<day hh:mm>, <who>)
- **Question**:
- **Options tested**:

  | Option | Measure 1 | Measure 2 | Verdict |
  |---|---|---|---|
  | A |  |  |  |
  | B |  |  |  |

- **Decision**:
- **Why (with the number)**:
- **Watch out** (the trap avoided: hallucination, hard-coding, key on the client side, unknown data...):
- **Analogy** for a non-technical juror:
- **Code**: `path/file.ts:L10-L25`
- **Partner quote** (if any):

## 3. Measurement log

| When | What | Value | How it was measured (script / command / sample) |
|---|---|---|---|
|  | Accuracy on the N case questions |  | `npm run eval`, N = |
|  | p50 LLM latency |  |  |
|  | Valid JSON rate |  |  |
|  | Time to first audio (voice) |  |  |
|  | Time per unit: baseline vs our product |  |  |
|  | Cost per call / per user per month |  |  |

## 4. Surprises (= "the result that surprised us")

-

## 5. Real vs simulated in the demo

| Real | Simulated |
|---|---|
|  |  |

## 6. Partner quotes (Saturday slots)

- "…" (name, role)
