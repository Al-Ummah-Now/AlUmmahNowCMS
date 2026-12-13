/**
 * Checked-in bilingual release history for AlUmmahNowCMS and AlUmmahNowUI releases that predate
 * `release-notes.json` (AUN-928).
 *
 * The indexer prefers entries here over "Summary not written"; admin editorial edits stored in D1
 * (`edited_at IS NOT NULL`) still override both.
 */
import rawHistory from "./history.json";
import type { IndexedRepo, ReleaseHighlight, ReleaseProduct } from "./types.ts";

export interface HistoricalProductEntry {
   product: ReleaseProduct;
   summary: { en: string; ar: string };
   highlights: ReleaseHighlight[];
}

export interface HistoricalReleaseEntry {
   products: HistoricalProductEntry[];
}

export type ReleaseHistoryMap = Record<IndexedRepo, Record<string, HistoricalReleaseEntry>>;

export const RELEASE_HISTORY = rawHistory as unknown as ReleaseHistoryMap;

export function lookupReleaseHistory(repo: IndexedRepo, tag: string): HistoricalReleaseEntry | null {
   return RELEASE_HISTORY[repo]?.[tag] ?? null;
}

export function lookupHistoricalProduct(repo: IndexedRepo, tag: string, product: ReleaseProduct): HistoricalProductEntry | null {
   const entry = lookupReleaseHistory(repo, tag);
   if (!entry) return null;
   return entry.products.find((p) => p.product === product) ?? null;
}
