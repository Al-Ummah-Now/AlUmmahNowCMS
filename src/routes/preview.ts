/**
 * Draft preview on www (docs/PUBLIC_API.md "Preview API"):
 *
 *   GET /preview/:kind/:id          staff (session gate + role): mint a token for this one row,
 *                                   303 → {WWW_URL}/preview?token=…  (the editor's "Preview on site")
 *   GET /preview/home/:locale       editors and admins: the same for the home page of one language
 *   GET /api/preview/v1/:kind/:id   www, server-side: `Authorization: Bearer <token>` → the row as
 *                                   the public Page/Post shape, whatever its status; a curated page
 *                                   with its list, drafts included and marked. Never cached.
 *   GET /api/preview/v1/home/:locale  the same for the home timeline
 *
 * The public API (/api/public/v1) is untouched: it still serves published rows only, and never a draft
 * of the timeline or of a list.
 */
import { isStaffPost } from "../lib/staff-writer.ts";
import { postAuthor, subOfUser } from "../lib/scholars/ownership.ts";
import { Hono, type Context } from "hono";
import { ConfigError, runtimeConfig, type Env } from "../env.ts";
import { errText, log } from "../lib/log.ts";
import { bearer, isPreviewKind, mintPreviewToken, verifyPreviewToken, type PreviewKind, type PreviewTarget } from "../lib/preview.ts";
import { cursorOf, parseCursor } from "../lib/feed/model.ts";
import { previewItems } from "../lib/feed/source.ts";
import { LIST_PAGE_SIZE, previewCuratedItems } from "../lib/lists.ts";
import type { AppEnv } from "../types.ts";
import { publishState } from "../lib/schedule.ts";
import { pageOf, postOf, toIso } from "./public-api.ts";
import { renderErrorStatus, renderStatus } from "./sso.ts";

type Row = Record<string, unknown>;

const PRIVATE_JSON = {
   "Cache-Control": "private, no-store",
   "X-Robots-Tag": "noindex, nofollow",
   "X-Content-Type-Options": "nosniff",
   "Referrer-Policy": "no-referrer",
};

type C = Context<{ Bindings: Env }>;
/** Items per page of the home preview: www's own page size. */
const HOME_PAGE = 20;

function fail(c: C, status: 400 | 401 | 404 | 503, error: string) {
   return c.json({ error }, status, PRIVATE_JSON);
}

const rowOf = (env: Env, kind: PreviewKind, id: number) => env.DB.prepare(`SELECT * FROM ${kind} WHERE id = ?1 LIMIT 1`).bind(id).first<Row>();

/** The token's expiry (epoch ms) when it opens exactly `target`, else the error answer. */
async function authorize(c: C, target: PreviewTarget): Promise<number | Response> {
   let secret: string;
   try {
      secret = runtimeConfig(c.env).jwtSecret;
   } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      return fail(c, 503, "unavailable");
   }
   const verdict = await verifyPreviewToken(secret, bearer(c.req.header("Authorization")));
   if (!verdict.ok) return fail(c, 401, verdict.reason === "expired" ? "expired_token" : "invalid_token");
   // Bound to one target: a token for another row, kind or language is no token at all.
   if (verdict.claims.k !== target.k || verdict.claims.id !== target.id) return fail(c, 401, "invalid_token");
   return verdict.claims.exp * 1000;
}

/** Mounted at /api/preview/v1, before the runtime-config middleware (like the public API). */
export function previewApi(): Hono<{ Bindings: Env }> {
   const api = new Hono<{ Bindings: Env }>();

   // Home: pinned (first page only), then newest first by cursor, as GET /api/public/v1/timeline.
   api.get("/home/:locale{en|ar}", async (c) => {
      const l = c.req.param("locale") as "en" | "ar";
      const expires = await authorize(c, { k: "home", id: l });
      if (typeof expires !== "number") return expires;
      const raw = c.req.query("before");
      const cursor = raw ? parseCursor(raw) : null;
      if (raw && !cursor) return fail(c, 400, "bad_request");
      const before = cursor ? { iso: new Date(cursor.ms).toISOString(), key: cursor.key } : undefined;
      const [pinned, rows] = await Promise.all([
         cursor ? Promise.resolve([]) : previewItems(c.env, l, { pinned: true }),
         previewItems(c.env, l, { pinned: false, before, limit: HOME_PAGE + 1 }),
      ]);
      const items = rows.slice(0, HOME_PAGE);
      return c.json(
         {
            kind: "home",
            locale: l,
            expires_at: toIso(expires),
            edit_url: `${c.env.PUBLIC_URL.replace(/\/+$/, "")}/timeline?locale=${l}`,
            timeline: { pinned, items, next: rows.length > HOME_PAGE ? cursorOf(items[items.length - 1]) : null },
         },
         200,
         PRIVATE_JSON,
      );
   });

   api.get("/:kind/:id{[0-9]{1,15}}", async (c) => {
      const kind = c.req.param("kind");
      if (!isPreviewKind(kind)) return fail(c, 404, "not_found");
      const id = Number(c.req.param("id"));
      const expires = await authorize(c, { k: kind, id });
      if (typeof expires !== "number") return expires;
      const row = await rowOf(c.env, kind, id);
      if (!row) return fail(c, 404, "not_found");
      // A curated page's list, by page as www's list page asks for it (?page=N).
      const rawPage = c.req.query("page") ?? "1";
      if (!/^[1-9]\d{0,3}$/.test(rawPage)) return fail(c, 400, "bad_request");
      const page = Number(rawPage);
      const list = kind === "pages" && row.list_kind === "curated" ? await previewCuratedItems(c.env, id, page) : null;
      const publicUrl = c.env.PUBLIC_URL.replace(/\/+$/, "");
      return c.json(
         {
            kind: kind === "pages" ? "page" : "post",
            id,
            // "scheduled" = published with a go-live time still ahead: not on the site yet (#7).
            status: publishState(row),
            expires_at: toIso(expires),
            edit_url: `${publicUrl}/${kind}/${id}`,
            content: kind === "pages" ? await pageOf(c.env, row) : await postOf(c.env, row),
            ...(list ? { list: { pinned: list.pinned, items: list.items, page_number: page, pages: Math.max(1, Math.ceil(list.total / LIST_PAGE_SIZE)), total: list.total } } : {}),
         },
         200,
         PRIVATE_JSON,
      );
   });

   api.all("*", (c) => fail(c, 404, "not_found"));
   api.onError((err, c) => {
      log.error("preview api error", { error: errText(err) });
      return c.json({ error: "internal_error" }, 500, PRIVATE_JSON);
   });
   return api;
}

/** Mounted at /preview behind the staff session gate (src/index.ts). */
export function previewRoutes(): Hono<AppEnv> {
   const r = new Hono<AppEnv>();
   const open = async (c: Context<AppEnv>, target: PreviewTarget) => {
      const cfg = c.get("cfg");
      const { token } = await mintPreviewToken(cfg.jwtSecret, target);
      return new Response(null, {
         status: 303,
         headers: { Location: `${cfg.wwwUrl}/preview?token=${encodeURIComponent(token)}`, "Referrer-Policy": "no-referrer" },
      });
   };
   // The home timeline's drafts: whoever edits the Timeline screen, nobody else.
   r.get("/home/:locale{en|ar}", async (c) => {
      const role = c.get("user")?.role;
      if (role !== "admin" && role !== "editor") return renderStatus(c, "no_access", 403);
      return open(c, { k: "home", id: c.req.param("locale") as "en" | "ar" });
   });
   r.get("/:kind/:id{[0-9]{1,15}}", async (c) => {
      const kind = c.req.param("kind");
      const role = c.get("user")?.role;
      if (role !== "admin" && role !== "editor" && role !== "staff_writer" && role !== "writer") return renderStatus(c, "no_access", 403);
      if (!isPreviewKind(kind)) return renderErrorStatus(c, "not_found", 404);
      const id = Number(c.req.param("id"));
      // A writer previews only their own posts (docs/SCHOLARS.md §2).
      if (role === "writer" && (kind !== "posts" || (await postAuthor(c.env.DB, id)) !== (await subOfUser(c.env.DB, c.get("user").id)))) return renderErrorStatus(c, "not_found", 404);
      // A staff writer previews Al Ummah Now's own posts only
      if (role === "staff_writer" && (kind !== "posts" || (await isStaffPost(c.env.DB, id)) !== true)) return renderErrorStatus(c, "not_found", 404);
      const row = await c.env.DB.prepare(`SELECT id FROM ${kind} WHERE id = ?1 LIMIT 1`).bind(id).first();
      if (!row) return renderErrorStatus(c, "not_found", 404);
      return open(c, { k: kind, id });
   });
   r.all("*", (c) => renderErrorStatus(c, "not_found", 404));
   return r;
}
