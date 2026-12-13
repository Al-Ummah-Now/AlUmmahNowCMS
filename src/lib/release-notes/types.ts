/**
 * Shared types and schema-v1 validator for CMS release notes (AUN-RELEASE-NOTES §1–§2).
 */

export const INDEXED_REPOS = ["AlUmmahNowCMS", "AlUmmahNowUI"] as const;
export type IndexedRepo = (typeof INDEXED_REPOS)[number];

export const RELEASE_PRODUCTS = ["www", "cms"] as const;
export type ReleaseProduct = (typeof RELEASE_PRODUCTS)[number];

export const HIGHLIGHT_KINDS = ["new", "improved", "fixed", "security"] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

export const RELEASE_STATUSES = ["live", "rolled-back", "superseded"] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export interface ReleaseHighlight {
   en: string;
   ar: string;
   kind: HighlightKind;
}

export interface ReleaseTechnicalItem {
   pr: number;
   title: string;
   url: string;
   area: string;
}

export interface ReleaseDeployedItem {
   worker: string;
   version: string;
   app?: string;
}

export interface ReleaseProductAsset {
   product: ReleaseProduct;
   summary: { en: string; ar: string };
   highlights: ReleaseHighlight[];
   technical: ReleaseTechnicalItem[];
   migrations: string[];
   deployed: ReleaseDeployedItem[];
}

export interface ReleaseAssetDocument {
   schema: 1;
   repo: IndexedRepo;
   tag: string;
   publishedAt: string;
   previousTag: string | null;
   compareUrl: string;
   status: ReleaseStatus;
   rollbackUrl: string | null;
   rollbackReason: string | null;
   products: ReleaseProductAsset[];
}

export interface JobLogEntry {
   at: string;
   level: "info" | "warn" | "error";
   msg: string;
}

export interface ReleaseNoteRecord {
   id: number;
   repo: IndexedRepo;
   tag: string;
   product: ReleaseProduct;
   status: ReleaseStatus;
   published_at: string;
   previous_tag: string | null;
   compare_url: string | null;
   release_url: string | null;
   rollback_url: string | null;
   rollback_reason: string | null;
   summary_en: string;
   summary_ar: string;
   summary_missing: boolean;
   highlights: ReleaseHighlight[];
   technical: ReleaseTechnicalItem[];
   migrations: string[];
   deployed: ReleaseDeployedItem[];
   source: "asset" | "backfill" | "manual";
   edited_at: string | null;
   edited_by_id: number | null;
   edited_by_email: string | null;
   edited_by_name: string | null;
   indexed_at: string;
   updated_at: string;
}

export interface ReleaseNoteEditRecord {
   id: number;
   release_note_id: number;
   repo: string;
   tag: string;
   product: string;
   actor_id: number | null;
   actor_email: string | null;
   actor_name: string | null;
   before_json: string;
   after_json: string;
   created_at: string;
}

export interface ReleaseIndexJob {
   id: string;
   repo: IndexedRepo;
   tag: string;
   kind: "feed" | "tag" | "backfill";
   status: "queued" | "running" | "retrying" | "done" | "dead";
   attempts: number;
   max_attempts: number;
   next_attempt_at: string | null;
   last_error: string | null;
   logs: JobLogEntry[];
   meta: Record<string, unknown> | null;
   dead_at: string | null;
   resolved_at: string | null;
   trigger: string;
   created_at: string;
   updated_at: string;
}

/** Standard production release tag: vYYYY.MM.DD or vYYYY.MM.DD.N. Excludes local-stack-* tags. */
const RELEASE_TAG_RE = /^v\d{4}\.\d{2}\.\d{2}(?:\.\d+)?$/;

export function isReleaseTag(tag: string): boolean {
   return RELEASE_TAG_RE.test(tag);
}

export function isIndexedRepo(repo: unknown): repo is IndexedRepo {
   return typeof repo === "string" && (INDEXED_REPOS as readonly string[]).includes(repo);
}

export function isReleaseProduct(product: unknown): product is ReleaseProduct {
   return typeof product === "string" && (RELEASE_PRODUCTS as readonly string[]).includes(product);
}

export function defaultProductForRepo(repo: IndexedRepo): ReleaseProduct {
   return repo === "AlUmmahNowUI" ? "www" : "cms";
}

export type IndexErrorCode = "server_error" | "rate_limited" | "timeout" | "network" | "invalid_asset" | "unknown";

/** Classify a raw indexer error into a safe, localizable error code (raw text stays inside Logs). */
export function classifyIndexError(raw: string | null | undefined): IndexErrorCode {
   const s = (raw ?? "").trim();
   if (!s) return "unknown";
   if (/HTTP\s*5\d\d/i.test(s)) return "server_error";
   if (/HTTP\s*(?:429|403)/i.test(s)) return "rate_limited";
   if (/abort|timeout|timed out/i.test(s)) return "timeout";
   if (/invalid release-notes\.json|not valid json|exceeded \d+ bytes|schema/i.test(s)) return "invalid_asset";
   if (/network|fetch failed|econn|dns|enotfound/i.test(s)) return "network";
   return "unknown";
}

export function repoUrl(repo: IndexedRepo): string {
   return `https://github.com/Al-Ummah-Now/${repo}`;
}

export function releaseUrl(repo: IndexedRepo, tag: string): string {
   return `${repoUrl(repo)}/releases/tag/${encodeURIComponent(tag)}`;
}

/** Validate an Arabic release-note sentence: Arabic script required; no Latin, ASCII digits, «·» or «فيديو». */
export function isValidArabicReleaseText(text: string): boolean {
   const s = text.trim();
   if (!s) return false;
   if (!/[\u0600-\u06FF]/.test(s)) return false;
   if (/[A-Za-z0-9·]/.test(s)) return false;
   if (/فيديو/.test(s)) return false;
   return true;
}

function safeHttpsUrl(raw: unknown): string | null {
   if (typeof raw !== "string") return null;
   const s = raw.trim();
   if (!s.startsWith("https://") || s.length > 2048) return null;
   try {
      const u = new URL(s);
      return u.protocol === "https:" ? u.toString() : null;
   } catch {
      return null;
   }
}

function asStr(raw: unknown, max = 2000): string {
   return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

/** Parse and validate a `release-notes.json` asset (schema v1). */
export function parseReleaseNotesAsset(
   raw: unknown,
   expected: { repo: IndexedRepo; tag: string },
): { ok: true; doc: ReleaseAssetDocument } | { ok: false; reason: string } {
   if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, reason: "asset is not a JSON object" };
   }
   const obj = raw as Record<string, unknown>;
   if (obj.schema !== 1) return { ok: false, reason: `unsupported schema: ${String(obj.schema)}` };
   if (obj.repo !== expected.repo) return { ok: false, reason: `repo mismatch: expected ${expected.repo}, got ${String(obj.repo)}` };
   if (obj.tag !== expected.tag) return { ok: false, reason: `tag mismatch: expected ${expected.tag}, got ${String(obj.tag)}` };

   const publishedAt = asStr(obj.publishedAt, 64);
   if (!publishedAt || Number.isNaN(Date.parse(publishedAt))) {
      return { ok: false, reason: "missing or invalid publishedAt" };
   }
   const previousTag = typeof obj.previousTag === "string" && obj.previousTag.trim() ? obj.previousTag.trim().slice(0, 64) : null;
   const compareUrl = safeHttpsUrl(obj.compareUrl) ?? `${repoUrl(expected.repo)}/tree/${encodeURIComponent(expected.tag)}`;
   const statusRaw = asStr(obj.status, 32);
   const status: ReleaseStatus = statusRaw === "rolled-back" ? "rolled-back" : statusRaw === "superseded" ? "superseded" : "live";
   const rollbackObj = obj.rollback && typeof obj.rollback === "object" && !Array.isArray(obj.rollback) ? (obj.rollback as Record<string, unknown>) : null;
   const rollbackUrl = safeHttpsUrl(obj.rollbackUrl) ?? safeHttpsUrl(rollbackObj?.runUrl);
   const rollbackReason = asStr(rollbackObj?.reason, 300) || null;

   if (!Array.isArray(obj.products) || obj.products.length === 0) {
      return { ok: false, reason: "products array is empty or missing" };
   }

   const products: ReleaseProductAsset[] = [];
   for (const p of obj.products) {
      if (!p || typeof p !== "object" || Array.isArray(p)) continue;
      const po = p as Record<string, unknown>;
      if (!isReleaseProduct(po.product)) continue;
      const sum = po.summary && typeof po.summary === "object" && !Array.isArray(po.summary) ? (po.summary as Record<string, unknown>) : {};
      const summaryEn = asStr(sum.en, 1500);
      const summaryAr = asStr(sum.ar, 1500);

      const highlights: ReleaseHighlight[] = [];
      if (Array.isArray(po.highlights)) {
         for (const h of po.highlights.slice(0, 50)) {
            if (!h || typeof h !== "object" || Array.isArray(h)) continue;
            const ho = h as Record<string, unknown>;
            const kind: HighlightKind = (HIGHLIGHT_KINDS as readonly string[]).includes(String(ho.kind)) ? (ho.kind as HighlightKind) : "improved";
            const en = asStr(ho.en, 500);
            const ar = asStr(ho.ar, 500);
            if (en || ar) highlights.push({ en, ar, kind });
         }
      }

      const technical: ReleaseTechnicalItem[] = [];
      if (Array.isArray(po.technical)) {
         for (const t of po.technical.slice(0, 200)) {
            if (!t || typeof t !== "object" || Array.isArray(t)) continue;
            const to = t as Record<string, unknown>;
            const pr = Number(to.pr);
            const title = asStr(to.title, 300);
            const url = safeHttpsUrl(to.url) ?? (Number.isInteger(pr) && pr > 0 ? `${repoUrl(expected.repo)}/pull/${pr}` : "");
            const area = asStr(to.area, 120) || "general";
            if (Number.isInteger(pr) && pr > 0 && title) {
               technical.push({ pr, title, url, area });
            }
         }
      }

      const migrations = Array.isArray(po.migrations)
         ? po.migrations
              .map((m) => asStr(m, 200))
              .filter(Boolean)
              .slice(0, 100)
         : [];

      const deployed: ReleaseDeployedItem[] = [];
      if (Array.isArray(po.deployed)) {
         for (const d of po.deployed.slice(0, 50)) {
            if (typeof d === "string" && d.trim()) {
               const [worker, version = ""] = d.trim().split("@");
               deployed.push({ worker: worker.slice(0, 120), version: version.slice(0, 120) });
            } else if (d && typeof d === "object" && !Array.isArray(d)) {
               const dObj = d as Record<string, unknown>;
               const worker = asStr(dObj.worker ?? dObj.name ?? dObj.app, 120);
               const version = asStr(dObj.version ?? dObj.candidate, 120);
               const app = asStr(dObj.app, 80) || undefined;
               if (worker) deployed.push({ worker, version, ...(app ? { app } : {}) });
            }
         }
      }

      products.push({
         product: po.product,
         summary: { en: summaryEn, ar: summaryAr },
         highlights,
         technical,
         migrations,
         deployed,
      });
   }

   if (!products.length) {
      return { ok: false, reason: "no supported products (www or cms) in asset" };
   }

   return {
      ok: true,
      doc: {
         schema: 1,
         repo: expected.repo,
         tag: expected.tag,
         publishedAt,
         previousTag,
         compareUrl,
         status,
         rollbackUrl,
         rollbackReason,
         products,
      },
   };
}
