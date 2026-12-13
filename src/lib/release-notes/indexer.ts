/**
 * Queued release-notes indexer with retry, exponential backoff, DLQ flagging and per-job logs
 * (AUN-RELEASE-NOTES §2).
 *
 * Uses GitHub's public Atom feeds (`releases.atom`, plus `tags.atom` during backfill) and public
 * release asset downloads (`release-notes.json`), requiring no GitHub API token.
 */
import { extractBackfillTechnical, parseAtomFeed, type AtomReleaseEntry } from "./atom.ts";
import { lookupHistoricalProduct, lookupReleaseHistory } from "./history.ts";
import { mapJobRow, recomputeProductStatuses, upsertReleaseNote } from "./store.ts";
import {
   defaultProductForRepo,
   INDEXED_REPOS,
   parseReleaseNotesAsset,
   releaseUrl,
   repoUrl,
   type IndexedRepo,
   type JobLogEntry,
   type ReleaseIndexJob,
} from "./types.ts";

export const MAX_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 60_000;
export const MAX_BACKOFF_MS = 30 * 60_000;
export const FETCH_TIMEOUT_MS = 10_000;
export const FEED_MAX_BYTES = 2 * 1024 * 1024;
export const ASSET_MAX_BYTES = 512 * 1024;
/** Re-check this many newest tags on every feed poll so rollbacks/asset edits are picked up promptly. */
export const RECHECK_NEWEST_TAGS = 3;
const FEED_TAG = "__feed__";
const MAX_LOGS = 40;

export function backoffMs(attempts: number): number {
   return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
}

function isoNow(now: Date): string {
   return now.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function makeJobId(repo: IndexedRepo, tag: string, now: Date): string {
   const rand = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID().slice(0, 8) : Math.random().toString(16).slice(2, 10);
   return `rn_${repo === "AlUmmahNowUI" ? "ui" : "cms"}_${tag.replace(/[^A-Za-z0-9._-]/g, "")}_${now.getTime().toString(36)}_${rand}`;
}

function appendLog(logs: JobLogEntry[], level: JobLogEntry["level"], msg: string, now: Date): JobLogEntry[] {
   const next = [...logs, { at: isoNow(now), level, msg: msg.slice(0, 500) }];
   return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next;
}

async function fetchBounded(
   fetchImpl: typeof fetch,
   url: string,
   maxBytes: number,
): Promise<{ status: number; text: string } | { status: number; tooLarge: true }> {
   const controller = new AbortController();
   const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
   try {
      const res = await fetchImpl(url, {
         signal: controller.signal,
         headers: { "User-Agent": "AlUmmahNowCMS-release-notes-indexer", Accept: "*/*" },
         redirect: "follow",
      });
      if (res.status === 404) return { status: 404, text: "" };
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
      const reader = res.body?.getReader();
      if (!reader) return { status: res.status, text: "" };
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
         const { done, value } = await reader.read();
         if (done) break;
         total += value.byteLength;
         if (total > maxBytes) {
            await reader.cancel();
            return { status: res.status, tooLarge: true };
         }
         chunks.push(value);
      }
      const merged = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
         merged.set(c, off);
         off += c.byteLength;
      }
      return { status: res.status, text: new TextDecoder("utf-8").decode(merged) };
   } finally {
      clearTimeout(timer);
   }
}

/** Enqueue a job if there isn't already an active (queued/running/retrying) job for (repo, tag, kind). */
export async function enqueueJob(
   db: D1Database,
   opts: {
      repo: IndexedRepo;
      tag: string;
      kind: "feed" | "tag" | "backfill";
      trigger: string;
      meta?: Record<string, unknown> | null;
      now?: Date;
   },
): Promise<{ id: string; created: boolean }> {
   const now = opts.now ?? new Date();
   const at = isoNow(now);
   const existing = await db
      .prepare(
         `SELECT id FROM release_index_jobs
          WHERE repo = ?1 AND tag = ?2 AND kind = ?3 AND status IN ('queued', 'running', 'retrying')
          LIMIT 1`,
      )
      .bind(opts.repo, opts.tag, opts.kind)
      .first<{ id: string }>();
   if (existing) return { id: existing.id, created: false };

   const id = makeJobId(opts.repo, opts.tag, now);
   const logs: JobLogEntry[] = [{ at, level: "info", msg: `Queued ${opts.kind} job (${opts.trigger})` }];
   await db
      .prepare(
         `INSERT INTO release_index_jobs (
            id, repo, tag, kind, status, attempts, max_attempts, next_attempt_at,
            last_error, logs_json, meta_json, dead_at, resolved_at, trigger, created_at, updated_at
          ) VALUES (?1, ?2, ?3, ?4, 'queued', 0, ?5, ?6, NULL, ?7, ?8, NULL, NULL, ?9, ?6, ?6)`,
      )
      .bind(id, opts.repo, opts.tag, opts.kind, MAX_ATTEMPTS, at, JSON.stringify(logs), opts.meta ? JSON.stringify(opts.meta) : null, opts.trigger)
      .run();
   return { id, created: true };
}

/** Enqueue feed polling jobs for both AlUmmahNowCMS and AlUmmahNowUI. */
export async function enqueueFeedPolls(db: D1Database, trigger: string, now = new Date()): Promise<number> {
   let created = 0;
   for (const repo of INDEXED_REPOS) {
      const res = await enqueueJob(db, { repo, tag: FEED_TAG, kind: "feed", trigger, now });
      if (res.created) created++;
   }
   return created;
}

async function resolvePriorDeadJobs(db: D1Database, repo: IndexedRepo, tag: string, now: Date): Promise<void> {
   const at = isoNow(now);
   await db
      .prepare("UPDATE release_index_jobs SET resolved_at = ?1, updated_at = ?1 WHERE repo = ?2 AND tag = ?3 AND status = 'dead' AND resolved_at IS NULL")
      .bind(at, repo, tag)
      .run();
}

async function runFeedJob(
   db: D1Database,
   job: ReleaseIndexJob,
   fetchImpl: typeof fetch,
   logs: JobLogEntry[],
   now: Date,
): Promise<{ logs: JobLogEntry[]; enqueued: number }> {
   const includeTagsFeed = job.meta?.includeTags === true;
   const urls = [`${repoUrl(job.repo)}/releases.atom`, ...(includeTagsFeed ? [`${repoUrl(job.repo)}/tags.atom`] : [])];
   const entriesByTag = new Map<string, AtomReleaseEntry>();

   for (const url of urls) {
      logs = appendLog(logs, "info", `Fetching ${url}`, now);
      const res = await fetchBounded(fetchImpl, url, FEED_MAX_BYTES);
      if ("tooLarge" in res) throw new Error(`Atom feed exceeded ${FEED_MAX_BYTES} bytes`);
      if (res.status === 404) {
         logs = appendLog(logs, "warn", `Feed returned 404: ${url}`, now);
         continue;
      }
      const parsed = parseAtomFeed(res.text, job.repo, includeTagsFeed ? 100 : 30);
      logs = appendLog(logs, "info", `Parsed ${parsed.length} release tag(s) from ${url}`, now);
      for (const e of parsed) {
         const existing = entriesByTag.get(e.tag);
         // Prefer entries with richer content HTML (tags.atom is often less truncated than releases.atom)
         if (!existing || e.contentHtml.length > existing.contentHtml.length) {
            entriesByTag.set(e.tag, e);
         }
      }
   }

   const entries = [...entriesByTag.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.tag.localeCompare(a.tag));
   const { results: indexedRows } = await db
      .prepare("SELECT DISTINCT tag FROM release_notes WHERE repo = ?1 AND summary_missing = 0")
      .bind(job.repo)
      .all<{ tag: string }>();
   const indexed = new Set(indexedRows.map((r) => r.tag));

   let enqueued = 0;
   const childKind = includeTagsFeed ? "backfill" : "tag";
   for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const shouldCheck = !indexed.has(entry.tag) || i < RECHECK_NEWEST_TAGS;
      if (!shouldCheck) continue;
      const r = await enqueueJob(db, {
         repo: job.repo,
         tag: entry.tag,
         kind: childKind,
         trigger: job.trigger,
         meta: {
            publishedAt: entry.publishedAt,
            title: entry.title,
            contentHtml: entry.contentHtml.slice(0, 8000),
         },
         now,
      });
      if (r.created) enqueued++;
   }

   logs = appendLog(logs, "info", `Enqueued ${enqueued} tag job(s) (${entries.length} release tag(s) found)`, now);
   return { logs, enqueued };
}

async function runTagJob(
   db: D1Database,
   job: ReleaseIndexJob,
   fetchImpl: typeof fetch,
   logs: JobLogEntry[],
   now: Date,
): Promise<{ logs: JobLogEntry[] }> {
   const assetUrl = `${repoUrl(job.repo)}/releases/download/${encodeURIComponent(job.tag)}/release-notes.json`;
   logs = appendLog(logs, "info", `Fetching ${assetUrl}`, now);
   const res = await fetchBounded(fetchImpl, assetUrl, ASSET_MAX_BYTES);
   if ("tooLarge" in res) throw new Error(`release-notes.json exceeded ${ASSET_MAX_BYTES} bytes`);

   if (res.status === 200) {
      let json: unknown;
      try {
         json = JSON.parse(res.text);
      } catch {
         throw new Error("release-notes.json is not valid JSON");
      }
      const validated = parseReleaseNotesAsset(json, { repo: job.repo, tag: job.tag });
      if (!validated.ok) throw new Error(`Invalid release-notes.json: ${validated.reason}`);

      const doc = validated.doc;
      for (const p of doc.products) {
         let summaryEn = p.summary.en;
         let summaryAr = p.summary.ar;
         let highlights = p.highlights;
         if (!summaryEn.trim() || !summaryAr.trim()) {
            const hist = lookupHistoricalProduct(doc.repo, doc.tag, p.product);
            if (hist) {
               if (!summaryEn.trim()) summaryEn = hist.summary.en;
               if (!summaryAr.trim()) summaryAr = hist.summary.ar;
               if (!highlights.length) highlights = hist.highlights;
            }
         }
         const missing = !summaryEn.trim() && !summaryAr.trim();
         await upsertReleaseNote(
            db,
            {
               repo: doc.repo,
               tag: doc.tag,
               product: p.product,
               status: doc.status,
               publishedAt: doc.publishedAt,
               previousTag: doc.previousTag,
               compareUrl: doc.compareUrl,
               releaseUrl: releaseUrl(doc.repo, doc.tag),
               rollbackUrl: doc.rollbackUrl,
               rollbackReason: doc.rollbackReason,
               summaryEn,
               summaryAr,
               summaryMissing: missing,
               highlights,
               technical: p.technical,
               migrations: p.migrations,
               deployed: p.deployed,
               source: "asset",
            },
            now,
         );
         await recomputeProductStatuses(db, doc.repo, p.product);
      }
      logs = appendLog(logs, "info", `Indexed ${doc.products.length} product entry(ies) from release-notes.json (${doc.status})`, now);
      return { logs };
   }

   // 404: older release before release-notes.json existed -> prefer checked-in bilingual history over "Summary not written"
   const metaPublished = typeof job.meta?.publishedAt === "string" && !Number.isNaN(Date.parse(job.meta.publishedAt)) ? job.meta.publishedAt : isoNow(now);
   const metaTitle = typeof job.meta?.title === "string" ? job.meta.title : job.tag;
   const metaHtml = typeof job.meta?.contentHtml === "string" ? job.meta.contentHtml : "";
   const technical = extractBackfillTechnical(job.repo, metaHtml, metaTitle);
   const hist = lookupReleaseHistory(job.repo, job.tag);

   if (hist && hist.products.length > 0) {
      logs = appendLog(
         logs,
         "info",
         `No release-notes.json (404); applied checked-in history for ${hist.products.map((p) => p.product).join(", ")} (${technical.length} PR link(s))`,
         now,
      );
      for (const hp of hist.products) {
         await upsertReleaseNote(
            db,
            {
               repo: job.repo,
               tag: job.tag,
               product: hp.product,
               status: "live",
               publishedAt: metaPublished,
               previousTag: null,
               compareUrl: `${repoUrl(job.repo)}/tree/${encodeURIComponent(job.tag)}`,
               releaseUrl: releaseUrl(job.repo, job.tag),
               rollbackUrl: null,
               rollbackReason: null,
               summaryEn: hp.summary.en,
               summaryAr: hp.summary.ar,
               summaryMissing: false,
               highlights: hp.highlights,
               technical,
               migrations: [],
               deployed: [],
               source: "backfill",
            },
            now,
         );
         await recomputeProductStatuses(db, job.repo, hp.product);
      }
      return { logs };
   }

   const product = defaultProductForRepo(job.repo);
   logs = appendLog(logs, "info", `No release-notes.json (404); storing backfill entry for ${product} (${technical.length} PR link(s))`, now);
   await upsertReleaseNote(
      db,
      {
         repo: job.repo,
         tag: job.tag,
         product,
         status: "live",
         publishedAt: metaPublished,
         previousTag: null,
         compareUrl: `${repoUrl(job.repo)}/tree/${encodeURIComponent(job.tag)}`,
         releaseUrl: releaseUrl(job.repo, job.tag),
         rollbackUrl: null,
         rollbackReason: null,
         summaryEn: "",
         summaryAr: "",
         summaryMissing: true,
         highlights: [],
         technical,
         migrations: [],
         deployed: [],
         source: "backfill",
      },
      now,
   );
   await recomputeProductStatuses(db, job.repo, product);
   return { logs };
}

export interface ProcessQueueResult {
   processed: number;
   succeeded: number;
   retrying: number;
   dead: number;
}

/** Process due queued/retrying release-index jobs, oldest first. */
export async function processReleaseIndexQueue(
   db: D1Database,
   fetchImpl: typeof fetch = fetch,
   opts: { limit?: number; now?: Date } = {},
): Promise<ProcessQueueResult> {
   const limit = Math.min(Math.max(opts.limit ?? 15, 1), 50);
   const out: ProcessQueueResult = { processed: 0, succeeded: 0, retrying: 0, dead: 0 };

   for (let i = 0; i < limit; i++) {
      const now = opts.now ?? new Date();
      const at = isoNow(now);
      const raw = await db
         .prepare(
            `SELECT * FROM release_index_jobs
             WHERE status IN ('queued', 'retrying') AND (next_attempt_at IS NULL OR next_attempt_at <= ?1)
             ORDER BY CASE WHEN kind = 'feed' THEN 0 ELSE 1 END, COALESCE(next_attempt_at, ''), created_at ASC
             LIMIT 1`,
         )
         .bind(at)
         .first<Record<string, unknown>>();
      if (!raw) break;

      const job = mapJobRow(raw as never);
      // Compare-and-set claim so concurrent workers never run the same job twice
      const claim = await db
         .prepare("UPDATE release_index_jobs SET status = 'running', updated_at = ?1 WHERE id = ?2 AND status = ?3 AND updated_at = ?4")
         .bind(at, job.id, job.status, job.updated_at)
         .run();
      if (claim.meta.changes === 0) continue;

      out.processed++;
      let logs = appendLog(job.logs, "info", `Attempt ${job.attempts + 1} of ${job.max_attempts} started`, now);

      try {
         if (job.kind === "feed") {
            const r = await runFeedJob(db, job, fetchImpl, logs, now);
            logs = r.logs;
         } else {
            const r = await runTagJob(db, job, fetchImpl, logs, now);
            logs = r.logs;
         }
         const doneAt = isoNow(opts.now ?? new Date());
         logs = appendLog(logs, "info", "Completed successfully", opts.now ?? new Date());
         await db
            .prepare(
               `UPDATE release_index_jobs
                SET status = 'done', attempts = ?1, last_error = NULL, next_attempt_at = NULL,
                    dead_at = NULL, resolved_at = ?2, logs_json = ?3, updated_at = ?2
                WHERE id = ?4`,
            )
            .bind(job.attempts + 1, doneAt, JSON.stringify(logs), job.id)
            .run();
         await resolvePriorDeadJobs(db, job.repo, job.tag, opts.now ?? new Date());
         out.succeeded++;
      } catch (err) {
         const failNow = opts.now ?? new Date();
         const failAt = isoNow(failNow);
         const reason = err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300);
         const attempts = job.attempts + 1;
         logs = appendLog(logs, "error", `Failed: ${reason}`, failNow);

         if (attempts >= job.max_attempts) {
            logs = appendLog(logs, "error", "Max attempts reached; moved to dead-letter state", failNow);
            await db
               .prepare(
                  `UPDATE release_index_jobs
                   SET status = 'dead', attempts = ?1, last_error = ?2, next_attempt_at = NULL,
                       dead_at = ?3, resolved_at = NULL, logs_json = ?4, updated_at = ?3
                   WHERE id = ?5`,
               )
               .bind(attempts, reason, failAt, JSON.stringify(logs), job.id)
               .run();
            out.dead++;
         } else {
            const nextAt = isoNow(new Date(failNow.getTime() + backoffMs(attempts)));
            logs = appendLog(logs, "warn", `Scheduled retry at ${nextAt}`, failNow);
            await db
               .prepare(
                  `UPDATE release_index_jobs
                   SET status = 'retrying', attempts = ?1, last_error = ?2, next_attempt_at = ?3,
                       logs_json = ?4, updated_at = ?5
                   WHERE id = ?6`,
               )
               .bind(attempts, reason, nextAt, JSON.stringify(logs), failAt, job.id)
               .run();
            out.retrying++;
         }
      }
   }

   return out;
}

/** Admin "Check now": enqueue feed polls for both repos and immediately process a batch. */
export async function checkNow(db: D1Database, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<ProcessQueueResult> {
   await enqueueFeedPolls(db, "manual", now);
   return processReleaseIndexQueue(db, fetchImpl, { limit: 25, now });
}

/** Admin "Backfill": poll both releases.atom and tags.atom for full history and process immediately. */
export async function startBackfill(db: D1Database, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<ProcessQueueResult> {
   for (const repo of INDEXED_REPOS) {
      await enqueueJob(db, { repo, tag: FEED_TAG, kind: "feed", trigger: "backfill", meta: { includeTags: true }, now });
   }
   return processReleaseIndexQueue(db, fetchImpl, { limit: 30, now });
}

/** Admin "Retry": requeue one dead job (or all dead jobs) and run the queue immediately. */
export async function retryDeadReleaseJobs(
   db: D1Database,
   fetchImpl: typeof fetch = fetch,
   opts: { jobId?: string; now?: Date } = {},
): Promise<{ requeued: number; run: ProcessQueueResult }> {
   const now = opts.now ?? new Date();
   const at = isoNow(now);
   const rows = opts.jobId
      ? await db
           .prepare("SELECT id, logs_json FROM release_index_jobs WHERE id = ?1 AND status = 'dead' AND resolved_at IS NULL")
           .bind(opts.jobId)
           .all<{ id: string; logs_json: string }>()
      : await db
           .prepare("SELECT id, logs_json FROM release_index_jobs WHERE status = 'dead' AND resolved_at IS NULL")
           .all<{ id: string; logs_json: string }>();

   let requeued = 0;
   for (const row of rows.results) {
      let logs: JobLogEntry[];
      try {
         logs = JSON.parse(row.logs_json) as JobLogEntry[];
      } catch {
         logs = [];
      }
      logs = appendLog(logs, "info", "Retry requested by admin", now);
      const res = await db
         .prepare(
            `UPDATE release_index_jobs
             SET status = 'queued', attempts = 0, dead_at = NULL, next_attempt_at = ?1,
                 logs_json = ?2, updated_at = ?1
             WHERE id = ?3`,
         )
         .bind(at, JSON.stringify(logs), row.id)
         .run();
      if (res.meta.changes > 0) requeued++;
   }

   const run = requeued > 0 ? await processReleaseIndexQueue(db, fetchImpl, { limit: Math.max(10, requeued * 2), now }) : { processed: 0, succeeded: 0, retrying: 0, dead: 0 };
   return { requeued, run };
}

/** True when a minute-cron tick falls on a 5-minute release-poll boundary. */
export function isReleasePollSlot(scheduledTimeMs: number): boolean {
   return Math.floor(scheduledTimeMs / 60_000) % 5 === 0;
}
