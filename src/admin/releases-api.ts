/**
 * Admin JSON API for release notes (AUN-RELEASE-NOTES §2–§4).
 * Mounted under `/admin/api/releases` (behind the session gate & CSRF Origin check).
 */
import { Hono } from "hono";
import type { AppEnv, Deps } from "../types.ts";
import { checkNow, retryDeadReleaseJobs, startBackfill } from "../lib/release-notes/indexer.ts";
import {
   deadReleaseJobs,
   editReleaseNoteSummary,
   listReleaseEdits,
   listReleaseNotes,
   markReleasesSeen,
   recentReleaseJobs,
   ReleaseEditError,
   releaseProductCounts,
   unreadReleaseCount,
} from "../lib/release-notes/store.ts";
import { HIGHLIGHT_KINDS, type HighlightKind } from "../lib/release-notes/types.ts";
import { sessionNames } from "../lib/actor-name.ts";

export function releasesApi(deps: Deps): Hono<AppEnv> {
   const r = new Hono<AppEnv>();

   r.get("/", async (c) => {
      const user = c.get("user");
      const productRaw = c.req.query("product");
      const product = productRaw === "www" || productRaw === "cms" ? productRaw : "all";
      const q = (c.req.query("q") ?? "").slice(0, 120);
      const isAdmin = user.role === "admin";
      const [items, counts, unread, dead, jobs] = await Promise.all([
         listReleaseNotes(c.env.DB, { product, q }),
         releaseProductCounts(c.env.DB),
         unreadReleaseCount(c.env.DB, Number(user.id)),
         isAdmin ? deadReleaseJobs(c.env.DB) : Promise.resolve({ items: [], total: 0 }),
         isAdmin ? recentReleaseJobs(c.env.DB, 30) : Promise.resolve([]),
      ]);
      c.header("cache-control", "no-store");
      return c.json({ data: { items, counts, unread, dead, jobs } });
   });

   r.post("/check", async (c) => {
      if (c.get("user").role !== "admin") return c.json({ error: "forbidden" }, 403);
      const result = await checkNow(c.env.DB, deps.fetch);
      c.header("cache-control", "no-store");
      return c.json({ data: result });
   });

   r.post("/backfill", async (c) => {
      if (c.get("user").role !== "admin") return c.json({ error: "forbidden" }, 403);
      const result = await startBackfill(c.env.DB, deps.fetch);
      c.header("cache-control", "no-store");
      return c.json({ data: result });
   });

   r.post("/retry", async (c) => {
      if (c.get("user").role !== "admin") return c.json({ error: "forbidden" }, 403);
      const body = (await c.req.json().catch(() => ({}))) as { jobId?: unknown };
      const jobId = typeof body.jobId === "string" && body.jobId.trim() ? body.jobId.trim().slice(0, 120) : undefined;
      const result = await retryDeadReleaseJobs(c.env.DB, deps.fetch, { jobId });
      c.header("cache-control", "no-store");
      return c.json({ data: result });
   });

   r.post("/seen", async (c) => {
      const userId = Number(c.get("user").id);
      if (Number.isFinite(userId)) await markReleasesSeen(c.env.DB, userId);
      c.header("cache-control", "no-store");
      return c.json({ data: { ok: true } });
   });

   r.get("/:id{[0-9]+}/edits", async (c) => {
      if (c.get("user").role !== "admin") return c.json({ error: "forbidden" }, 403);
      const edits = await listReleaseEdits(c.env.DB, Number(c.req.param("id")));
      c.header("cache-control", "no-store");
      return c.json({ data: edits });
   });

   r.patch("/:id{[0-9]+}", async (c) => {
      const user = c.get("user");
      if (user.role !== "admin") return c.json({ error: "forbidden" }, 403);
      const body = (await c.req.json().catch(() => null)) as {
         summary_en?: unknown;
         summary_ar?: unknown;
         highlights?: unknown;
      } | null;
      if (!body || typeof body !== "object") return c.json({ error: "bad_request", message: "Invalid JSON body" }, 400);

      const highlights: { en: string; ar: string; kind: HighlightKind }[] = [];
      if (Array.isArray(body.highlights)) {
         for (const item of body.highlights) {
            if (!item || typeof item !== "object" || Array.isArray(item)) continue;
            const o = item as Record<string, unknown>;
            const kind: HighlightKind = (HIGHLIGHT_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as HighlightKind) : "improved";
            highlights.push({
               en: typeof o.en === "string" ? o.en : "",
               ar: typeof o.ar === "string" ? o.ar : "",
               kind,
            });
         }
      }

      const names = sessionNames(user);
      try {
         const updated = await editReleaseNoteSummary(
            c.env.DB,
            Number(c.req.param("id")),
            {
               summaryEn: typeof body.summary_en === "string" ? body.summary_en : "",
               summaryAr: typeof body.summary_ar === "string" ? body.summary_ar : "",
               highlights,
            },
            {
               id: Number.isFinite(Number(user.id)) ? Number(user.id) : null,
               email: user.email,
               name: names.name || names.nameAr || user.email,
            },
         );
         c.header("cache-control", "no-store");
         return c.json({ data: updated });
      } catch (err) {
         if (err instanceof ReleaseEditError) {
            const status = err.code === "not_found" ? 404 : 400;
            return c.json({ error: err.code, message: err.message }, status);
         }
         throw err;
      }
   });

   return r;
}
