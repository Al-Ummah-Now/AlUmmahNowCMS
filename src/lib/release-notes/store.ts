/**
 * D1 storage for indexed release notes, admin edits (audited), unread tracking, and indexer jobs
 * (AUN-RELEASE-NOTES §2–§4).
 */
import {
   isValidArabicReleaseText,
   type HighlightKind,
   type IndexedRepo,
   type JobLogEntry,
   type ReleaseDeployedItem,
   type ReleaseHighlight,
   type ReleaseIndexJob,
   type ReleaseNoteEditRecord,
   type ReleaseNoteRecord,
   type ReleaseProduct,
   type ReleaseStatus,
   type ReleaseTechnicalItem,
} from "./types.ts";

interface RawReleaseRow {
   id: number;
   repo: string;
   tag: string;
   product: string;
   status: string;
   published_at: string;
   previous_tag: string | null;
   compare_url: string | null;
   release_url: string | null;
   rollback_url: string | null;
   rollback_reason: string | null;
   summary_en: string;
   summary_ar: string;
   summary_missing: number;
   highlights_json: string;
   technical_json: string;
   migrations_json: string;
   deployed_json: string;
   source: string;
   edited_at: string | null;
   edited_by_id: number | null;
   edited_by_email: string | null;
   edited_by_name: string | null;
   indexed_at: string;
   updated_at: string;
}

interface RawJobRow {
   id: string;
   repo: string;
   tag: string;
   kind: string;
   status: string;
   attempts: number;
   max_attempts: number;
   next_attempt_at: string | null;
   last_error: string | null;
   logs_json: string;
   meta_json: string | null;
   dead_at: string | null;
   resolved_at: string | null;
   trigger: string;
   created_at: string;
   updated_at: string;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
   if (!raw) return fallback;
   try {
      return JSON.parse(raw) as T;
   } catch {
      return fallback;
   }
}

function mapReleaseRow(r: RawReleaseRow): ReleaseNoteRecord {
   return {
      id: Number(r.id),
      repo: r.repo as IndexedRepo,
      tag: r.tag,
      product: r.product as ReleaseProduct,
      status: (r.status === "rolled-back" || r.status === "superseded" ? r.status : "live") as ReleaseStatus,
      published_at: r.published_at,
      previous_tag: r.previous_tag,
      compare_url: r.compare_url,
      release_url: r.release_url,
      rollback_url: r.rollback_url,
      rollback_reason: r.rollback_reason,
      summary_en: r.summary_en,
      summary_ar: r.summary_ar,
      summary_missing: Boolean(r.summary_missing),
      highlights: parseJson<ReleaseHighlight[]>(r.highlights_json, []),
      technical: parseJson<ReleaseTechnicalItem[]>(r.technical_json, []),
      migrations: parseJson<string[]>(r.migrations_json, []),
      deployed: parseJson<ReleaseDeployedItem[]>(r.deployed_json, []),
      source: (r.source === "backfill" || r.source === "manual" ? r.source : "asset") as "asset" | "backfill" | "manual",
      edited_at: r.edited_at,
      edited_by_id: r.edited_by_id != null ? Number(r.edited_by_id) : null,
      edited_by_email: r.edited_by_email,
      edited_by_name: r.edited_by_name,
      indexed_at: r.indexed_at,
      updated_at: r.updated_at,
   };
}

export function mapJobRow(r: RawJobRow): ReleaseIndexJob {
   return {
      id: r.id,
      repo: r.repo as IndexedRepo,
      tag: r.tag,
      kind: (r.kind === "feed" || r.kind === "backfill" ? r.kind : "tag") as ReleaseIndexJob["kind"],
      status: (["queued", "running", "retrying", "done", "dead"].includes(r.status) ? r.status : "queued") as ReleaseIndexJob["status"],
      attempts: Number(r.attempts),
      max_attempts: Number(r.max_attempts),
      next_attempt_at: r.next_attempt_at,
      last_error: r.last_error,
      logs: parseJson<JobLogEntry[]>(r.logs_json, []),
      meta: parseJson<Record<string, unknown> | null>(r.meta_json, null),
      dead_at: r.dead_at,
      resolved_at: r.resolved_at,
      trigger: r.trigger,
      created_at: r.created_at,
      updated_at: r.updated_at,
   };
}

export interface UpsertReleaseInput {
   repo: IndexedRepo;
   tag: string;
   product: ReleaseProduct;
   status: ReleaseStatus;
   publishedAt: string;
   previousTag: string | null;
   compareUrl: string | null;
   releaseUrl: string | null;
   rollbackUrl: string | null;
   rollbackReason: string | null;
   summaryEn: string;
   summaryAr: string;
   summaryMissing: boolean;
   highlights: ReleaseHighlight[];
   technical: ReleaseTechnicalItem[];
   migrations: string[];
   deployed: ReleaseDeployedItem[];
   source: "asset" | "backfill";
}

/**
 * Idempotent upsert by (repo, tag, product).
 * If an admin already edited the summary/highlights, keep their edited copy while still updating
 * status, rollback links, and technical details from the GitHub release.
 */
export async function upsertReleaseNote(db: D1Database, input: UpsertReleaseInput, now = new Date()): Promise<void> {
   const at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
   await db
      .prepare(
         `INSERT INTO release_notes (
            repo, tag, product, status, published_at, previous_tag, compare_url, release_url,
            rollback_url, rollback_reason, summary_en, summary_ar, summary_missing,
            highlights_json, technical_json, migrations_json, deployed_json, source, indexed_at, updated_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?19)
          ON CONFLICT (repo, tag, product) DO UPDATE SET
            status = excluded.status,
            published_at = excluded.published_at,
            previous_tag = COALESCE(excluded.previous_tag, release_notes.previous_tag),
            compare_url = COALESCE(excluded.compare_url, release_notes.compare_url),
            release_url = COALESCE(excluded.release_url, release_notes.release_url),
            rollback_url = COALESCE(excluded.rollback_url, release_notes.rollback_url),
            rollback_reason = COALESCE(excluded.rollback_reason, release_notes.rollback_reason),
            summary_en = CASE WHEN release_notes.edited_at IS NOT NULL THEN release_notes.summary_en ELSE excluded.summary_en END,
            summary_ar = CASE WHEN release_notes.edited_at IS NOT NULL THEN release_notes.summary_ar ELSE excluded.summary_ar END,
            summary_missing = CASE WHEN release_notes.edited_at IS NOT NULL THEN 0 ELSE excluded.summary_missing END,
            highlights_json = CASE WHEN release_notes.edited_at IS NOT NULL THEN release_notes.highlights_json ELSE excluded.highlights_json END,
            technical_json = excluded.technical_json,
            migrations_json = excluded.migrations_json,
            deployed_json = excluded.deployed_json,
            source = CASE WHEN release_notes.edited_at IS NOT NULL THEN release_notes.source ELSE excluded.source END,
            updated_at = excluded.updated_at`,
      )
      .bind(
         input.repo,
         input.tag,
         input.product,
         input.status,
         input.publishedAt,
         input.previousTag,
         input.compareUrl,
         input.releaseUrl,
         input.rollbackUrl,
         input.rollbackReason,
         input.summaryEn,
         input.summaryAr,
         input.summaryMissing ? 1 : 0,
         JSON.stringify(input.highlights),
         JSON.stringify(input.technical),
         JSON.stringify(input.migrations),
         JSON.stringify(input.deployed),
         input.source,
         at,
      )
      .run();
}

/**
 * Recompute live vs superseded status for one (repo, product) stream:
 * newest non-rolled-back release is `live`; older non-rolled-back releases become `superseded`;
 * `rolled-back` releases always stay `rolled-back`.
 */
export async function recomputeProductStatuses(db: D1Database, repo: IndexedRepo, product: ReleaseProduct): Promise<void> {
   const { results } = await db
      .prepare(
         `SELECT id, tag, status, published_at FROM release_notes
          WHERE repo = ?1 AND product = ?2
          ORDER BY published_at DESC, tag DESC, id DESC`,
      )
      .bind(repo, product)
      .all<{ id: number; tag: string; status: string; published_at: string }>();

   let foundLive = false;
   for (const row of results) {
      if (row.status === "rolled-back") continue;
      const desired: ReleaseStatus = !foundLive ? "live" : "superseded";
      if (!foundLive) foundLive = true;
      if (row.status !== desired) {
         await db.prepare("UPDATE release_notes SET status = ?1 WHERE id = ?2").bind(desired, row.id).run();
      }
   }
}

export async function listReleaseNotes(
   db: D1Database,
   opts: { product?: ReleaseProduct | "all"; q?: string; limit?: number } = {},
): Promise<ReleaseNoteRecord[]> {
   const where: string[] = [];
   const binds: unknown[] = [];
   if (opts.product && opts.product !== "all") {
      binds.push(opts.product);
      where.push(`product = ?${binds.length}`);
   }
   const q = (opts.q ?? "").trim();
   if (q) {
      const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      binds.push(like);
      const p = `?${binds.length}`;
      where.push(`(tag LIKE ${p} ESCAPE '\\' OR repo LIKE ${p} ESCAPE '\\' OR summary_en LIKE ${p} ESCAPE '\\' OR summary_ar LIKE ${p} ESCAPE '\\' OR highlights_json LIKE ${p} ESCAPE '\\' OR technical_json LIKE ${p} ESCAPE '\\')`);
   }
   const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
   binds.push(limit);
   const sql = `SELECT * FROM release_notes${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY published_at DESC, tag DESC, id DESC LIMIT ?${binds.length}`;
   const { results } = await db.prepare(sql).bind(...binds).all<RawReleaseRow>();
   return results.map(mapReleaseRow);
}

export async function releaseProductCounts(db: D1Database): Promise<{ all: number; www: number; cms: number }> {
   const { results } = await db
      .prepare("SELECT product, COUNT(*) AS n FROM release_notes GROUP BY product")
      .all<{ product: string; n: number }>();
   let www = 0;
   let cms = 0;
   for (const r of results) {
      if (r.product === "www") www = Number(r.n);
      if (r.product === "cms") cms = Number(r.n);
   }
   return { all: www + cms, www, cms };
}

export async function getReleaseNoteById(db: D1Database, id: number): Promise<ReleaseNoteRecord | null> {
   const row = await db.prepare("SELECT * FROM release_notes WHERE id = ?1").bind(id).first<RawReleaseRow>();
   return row ? mapReleaseRow(row) : null;
}

export async function listReleaseEdits(db: D1Database, releaseNoteId: number, limit = 20): Promise<ReleaseNoteEditRecord[]> {
   const { results } = await db
      .prepare("SELECT * FROM release_note_edits WHERE release_note_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2")
      .bind(releaseNoteId, limit)
      .all<ReleaseNoteEditRecord>();
   return results;
}

export interface EditSummaryInput {
   summaryEn: string;
   summaryAr: string;
   highlights: { en: string; ar: string; kind: HighlightKind }[];
}

export interface EditActor {
   id: number | null;
   email: string | null;
   name: string | null;
}

export class ReleaseEditError extends Error {
   readonly code: string;
   constructor(code: string, message: string) {
      super(message);
      this.code = code;
   }
}

/**
 * Admin edits summary + highlights for one release note (AUN-RELEASE-NOTES §1).
 * Both languages are required; technical details are immutable; every edit is audited.
 */
export async function editReleaseNoteSummary(
   db: D1Database,
   id: number,
   input: EditSummaryInput,
   actor: EditActor,
   now = new Date(),
): Promise<ReleaseNoteRecord> {
   const existing = await getReleaseNoteById(db, id);
   if (!existing) throw new ReleaseEditError("not_found", "Release note not found");

   const summaryEn = input.summaryEn.trim().slice(0, 1500);
   const summaryAr = input.summaryAr.trim().slice(0, 1500);
   if (!summaryEn || !summaryAr) {
      throw new ReleaseEditError("both_languages_required", "Both English and Arabic summaries are required");
   }
   if (!isValidArabicReleaseText(summaryAr)) {
      throw new ReleaseEditError("arabic_rules", "Arabic summary must be Arabic text without Latin letters, ASCII digits, middle dot, or فيديو");
   }

   const highlights: ReleaseHighlight[] = [];
   for (const item of input.highlights.slice(0, 30)) {
      const en = item.en.trim().slice(0, 400);
      const ar = item.ar.trim().slice(0, 400);
      if (!en && !ar) continue;
      if (!en || !ar) {
         throw new ReleaseEditError("both_languages_required", "Each highlight must include both English and Arabic");
      }
      if (!isValidArabicReleaseText(ar)) {
         throw new ReleaseEditError("arabic_rules", "Arabic highlights must not contain Latin letters, ASCII digits, middle dot, or فيديو");
      }
      const kind: HighlightKind = ["new", "improved", "fixed", "security"].includes(item.kind) ? item.kind : "improved";
      highlights.push({ en, ar, kind });
   }

   const at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
   const before = { summary_en: existing.summary_en, summary_ar: existing.summary_ar, highlights: existing.highlights };
   const after = { summary_en: summaryEn, summary_ar: summaryAr, highlights };

   await db.batch([
      db
         .prepare(
            `UPDATE release_notes
             SET summary_en = ?1, summary_ar = ?2, summary_missing = 0, highlights_json = ?3,
                 edited_at = ?4, edited_by_id = ?5, edited_by_email = ?6, edited_by_name = ?7, updated_at = ?4
             WHERE id = ?8`,
         )
         .bind(summaryEn, summaryAr, JSON.stringify(highlights), at, actor.id, actor.email, actor.name, id),
      db
         .prepare(
            `INSERT INTO release_note_edits (release_note_id, repo, tag, product, actor_id, actor_email, actor_name, before_json, after_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
         )
         .bind(id, existing.repo, existing.tag, existing.product, actor.id, actor.email, actor.name, JSON.stringify(before), JSON.stringify(after), at),
   ]);

   return (await getReleaseNoteById(db, id))!;
}

/** Per-admin unread release count (AUN-RELEASE-NOTES §4). */
export async function getLastSeenAt(db: D1Database, userId: number): Promise<string | null> {
   const row = await db.prepare("SELECT last_seen_at FROM release_notes_seen WHERE user_id = ?1").bind(userId).first<{ last_seen_at: string }>();
   return row?.last_seen_at ?? null;
}

export async function unreadReleaseCount(db: D1Database, userId: number): Promise<number> {
   const lastSeen = await getLastSeenAt(db, userId);
   const row = lastSeen
      ? await db.prepare("SELECT COUNT(*) AS n FROM release_notes WHERE indexed_at > ?1").bind(lastSeen).first<{ n: number }>()
      : await db.prepare("SELECT COUNT(*) AS n FROM release_notes").first<{ n: number }>();
   return Number(row?.n ?? 0);
}

export async function markReleasesSeen(db: D1Database, userId: number, now = new Date()): Promise<{ previousLastSeenAt: string | null }> {
   const previousLastSeenAt = await getLastSeenAt(db, userId);
   const latest = await db
      .prepare("SELECT tag, indexed_at FROM release_notes ORDER BY indexed_at DESC, id DESC LIMIT 1")
      .first<{ tag: string; indexed_at: string }>();
   const at = now.toISOString().replace(/\.\d{3}Z$/, "Z");
   const seenAt = latest && latest.indexed_at > at ? latest.indexed_at : at;
   await db
      .prepare(
         `INSERT INTO release_notes_seen (user_id, last_seen_at, last_seen_tag, updated_at)
          VALUES (?1, ?2, ?3, ?4)
          ON CONFLICT (user_id) DO UPDATE SET last_seen_at = excluded.last_seen_at, last_seen_tag = excluded.last_seen_tag, updated_at = excluded.updated_at`,
      )
      .bind(userId, seenAt, latest?.tag ?? null, at)
      .run();
   return { previousLastSeenAt };
}

/** Unresolved dead-lettered release index jobs (for Overview flag & /releases error banner). */
export async function deadReleaseJobs(db: D1Database, limit = 20): Promise<{ items: ReleaseIndexJob[]; total: number }> {
   const [rows, count] = await Promise.all([
      db
         .prepare("SELECT * FROM release_index_jobs WHERE status = 'dead' AND resolved_at IS NULL ORDER BY dead_at DESC, created_at DESC LIMIT ?1")
         .bind(limit)
         .all<RawJobRow>(),
      db.prepare("SELECT COUNT(*) AS n FROM release_index_jobs WHERE status = 'dead' AND resolved_at IS NULL").first<{ n: number }>(),
   ]);
   return {
      total: Number(count?.n ?? 0),
      items: rows.results.map(mapJobRow),
   };
}

/** Recent release index jobs (all states) for troubleshooting in the admin UI. */
export async function recentReleaseJobs(db: D1Database, limit = 30): Promise<ReleaseIndexJob[]> {
   const { results } = await db
      .prepare("SELECT * FROM release_index_jobs ORDER BY updated_at DESC, created_at DESC LIMIT ?1")
      .bind(limit)
      .all<RawJobRow>();
   return results.map(mapJobRow);
}
