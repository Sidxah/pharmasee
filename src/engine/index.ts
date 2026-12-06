/** The pure engine. The UI never imports this folder: it goes through src/lib/engine.ts. */
export { adultAgeOf, historyFromReview, inputFromBooklet, withUnphotographedSections } from "./booklet";
export { applyConflicts, sourceLabel } from "./conflicts";
export { ageOn, isIsoDay } from "./dates";
export {
  buildContext,
  coverageEvaluationDate,
  evaluate,
  evaluateCards,
  evaluateCoadministrationAnswer,
  generalWarnings,
  orderCards,
} from "./evaluate";
export {
  applyClusterGatewayAnswer,
  buildFollowUps,
  linkFollowUps,
  MAX_QUESTIONS_AT_A_TIME,
  withSituationAnswer,
  type CardEvaluator,
} from "./followups";
export { buildRefusal } from "./refusals";
export { CARD_ORDER } from "./types";
