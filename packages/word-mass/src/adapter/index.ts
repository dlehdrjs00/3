/** word-mass 게임 어댑터 공개 진입점 */
export { createWordMassAdapter, CARD_IDS, LOBBY_TTL_MS, MAX_RAW_TEXT_LEN } from './wordMassAdapter.ts';
export type { WordMassAdapterOptions, WordMassDeps } from './wordMassAdapter.ts';
export { computeAggregate, type AggregateInput, type LedgerRow } from './aggregate.ts';
export { WM_SCHEMA, WM_TABLES, migrateWordMass } from './schema.ts';
