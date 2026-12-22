/** Draft preview (src/routes/preview.ts): minting needs a staff session; the API needs a token for that one row. */
import { env } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mintPreviewToken, type PreviewTarget } from "../../src/lib/preview.ts";
import { insertPost, insertVideoEntry, resetFeed } from "./feed-helpers.ts";
import { cookiesOf, makeWorker, signIn } from "./helpers.ts";

const SECRET = "test-secret-0123456789abcdef0123456789abcdef";
const DRAFT = "PREVIEW-ONLY-DRAFT";
const now = "2026-11-08T10:00:00.000Z";

beforeAll(async () => {
   const db = env.DB;
   await db.batch([
      db.prepare("DELETE FROM pages WHERE id IN (901, 902, 903, 904)"),
      db.prepare("DELETE FROM posts WHERE id IN (901, 902)"),
      db.prepare(
         `INSERT INTO pages (id, slug, locale, translation_key, title, summary, body, status, published_at, show_in_sitemap, created_at, updated_at) VALUES
          (901, 'pv-draft', 'en', 'pv', '${DRAFT}', 'Sum', '# Draft body', 'draft', NULL, 1, '${now}', '${now}'),
          (902, 'pv-ar', 'ar', 'pv', 'مسودة', NULL, 'نص', 'published', '${now}', 1, '${now}', '${now}')`,
      ),
      db.prepare(
         `INSERT INTO pages (id, slug, locale, title, body, status, publish_at, published_at, show_in_sitemap, created_at, updated_at) VALUES
          (904, 'pv-later', 'en', 'Later', 'Soon', 'published', '2999-01-01T00:00:00.000Z', '2999-01-01T00:00:00.000Z', 1, '${now}', '${now}')`,
      ),
      db.prepare(
         `INSERT INTO posts (id, slug, locale, translation_key, title, excerpt, body, status, published_at, tags, author_name, created_at, updated_at) VALUES
          (901, 'pv-post', 'ar', NULL, 'خبر ${DRAFT}', NULL, 'متن', 'draft', NULL, '["أخبار"]', 'كاتب', '${now}', '${now}'),
          (902, 'pv-live', 'en', NULL, 'Live', NULL, 'B', 'published', '${now}', '[]', NULL, '${now}', '${now}')`,
      ),
   ]);
});

const tokenFor = async (kind: "pages" | "posts", id: number, at?: number) => (await mintPreviewToken(SECRET, { k: kind, id }, at)).token;
const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

describe("minting (GET /preview/:kind/:id)", () => {
   it("sends a signed-out browser to sign in, and back here afterwards", async () => {
      const res = await makeWorker()("/preview/pages/901");
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/sso/login?return=%2Fpreview%2Fpages%2F901");
   });

   it("an editor gets a 303 to www/preview with a token for that row only", async () => {
      const { callback } = await signIn(["Moderator"], { id: "pv-ed", email: "pv-ed@example.com" });
      const f = makeWorker();
      const res = await f("/preview/pages/901", { headers: { cookie: cookiesOf(callback) } });
      expect(res.status).toBe(303);
      const to = new URL(res.headers.get("location")!);
      expect(to.origin + to.pathname).toBe("https://www.test/preview");
      expect([...to.searchParams.keys()]).toEqual(["token"]);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      const token = to.searchParams.get("token")!;
      expect((await f("/api/preview/v1/pages/901", auth(token))).status).toBe(200);
      expect((await f("/api/preview/v1/pages/902", auth(token))).status).toBe(401);
   });

   it("the editor offers Preview on site for a saved draft, View on site for a published row", async () => {
      const { callback } = await signIn(["Moderator"], { id: "pv-ed2", email: "pv-ed2@example.com" });
      const f = makeWorker();
      const cookie = cookiesOf(callback);
      const draft = await (await f("/pages/901", { headers: { cookie } })).text();
      expect(draft).toContain('href="/preview/pages/901"');
      expect(draft).toContain("Preview on site");
      const published = await (await f("/pages/902", { headers: { cookie } })).text();
      expect(published).not.toContain("/preview/pages/902");
      expect(published).toContain("View on site");
      // www serves posts under /articles/ (not /posts/).
      const post = await (await f("/posts/902", { headers: { cookie } })).text();
      expect(post).toContain('href="https://www.test/en/articles/pv-live"');
      const fresh = await (await f("/pages/new", { headers: { cookie } })).text();
      expect(fresh).not.toContain("data-preview");
   });

   it("a missing row or kind is the friendly not-found page", async () => {
      const { callback } = await signIn(["Admin"], { id: "pv-ad", email: "pv-ad@example.com" });
      const f = makeWorker();
      const cookie = cookiesOf(callback);
      for (const path of ["/preview/pages/999999", "/preview/media/1", "/preview/pages/abc"]) {
         const res = await f(path, { headers: { cookie } });
         expect(res.status, path).toBe(404);
         expect(res.headers.get("content-type")).toContain("text/html");
      }
   });

   it("someone without a CMS role never gets a session, so never a token", async () => {
      const { callback } = await signIn(["User"], { id: "pv-viewer", email: "pv-viewer@example.com" });
      const res = await makeWorker()("/preview/pages/901", { headers: { cookie: cookiesOf(callback) } });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toMatch(/^\/sso\/login/);
   });
});

describe("preview API (GET /api/preview/v1/:kind/:id)", () => {
   it("serves the draft in the public Page shape, never cached, no CORS", async () => {
      const res = await makeWorker()("/api/preview/v1/pages/901", { headers: { Authorization: `Bearer ${await tokenFor("pages", 901)}`, Origin: "https://www.test" } });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      const body = (await res.json()) as Record<string, unknown> & { content: Record<string, unknown> };
      expect(body).toMatchObject({ kind: "page", id: 901, status: "draft", edit_url: "https://cms.test/pages/901" });
      expect(Date.parse(String(body.expires_at))).toBeGreaterThan(Date.now());
      expect(body.content).toMatchObject({ slug: "pv-draft", locale: "en", title: DRAFT, summary: "Sum", body: "# Draft body", cover: null });
      // Alternates stay published-only (the Arabic translation is published).
      expect(body.content.alternates).toEqual([{ locale: "ar", slug: "pv-ar" }]);
      expect(Object.keys(body.content).sort()).toEqual(
         ["alternates", "blocks", "body", "cover", "images", "list_kind", "locale", "published_at", "seo_description", "seo_title", "slug", "summary", "title", "updated_at"].sort(),
      );
      // The draft's blocks, exactly as the public Page serves them (a body-only row: one text block).
      expect(body.content.blocks).toEqual([{ id: "body", type: "markdown", appearance: { align: "start", width: "content", tone: "none", space: "m" }, text: "# Draft body" }]);
   });

   it("a scheduled row previews as scheduled while the public API still hides it", async () => {
      const f = makeWorker();
      const res = await f("/api/preview/v1/pages/904", auth(await tokenFor("pages", 904)));
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe("scheduled");
      expect((await f("/api/public/v1/pages/pv-later?locale=en")).status).toBe(404);
   });

   it("serves an Arabic draft post in the public Post shape", async () => {
      const res = await makeWorker()("/api/preview/v1/posts/901", auth(await tokenFor("posts", 901)));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { kind: string; content: Record<string, unknown> };
      expect(body.kind).toBe("post");
      expect(body.content).toMatchObject({ slug: "pv-post", locale: "ar", tags: ["أخبار"], author_name: "كاتب", alternates: [] });
   });

   it("401 without a token, with junk, for another row or kind, or once expired", async () => {
      const f = makeWorker();
      const read = async (path: string, init?: RequestInit) => {
         const res = await f(path, init);
         return { status: res.status, error: ((await res.json()) as { error: string }).error, cache: res.headers.get("cache-control") };
      };
      expect(await read("/api/preview/v1/pages/901")).toEqual({ status: 401, error: "invalid_token", cache: "private, no-store" });
      expect((await read("/api/preview/v1/pages/901", auth("v1.junk.junk"))).status).toBe(401);
      expect((await read("/api/preview/v1/pages/902", auth(await tokenFor("pages", 901)))).error).toBe("invalid_token");
      expect((await read("/api/preview/v1/posts/901", auth(await tokenFor("pages", 901)))).error).toBe("invalid_token");
      const old = await tokenFor("pages", 901, Math.floor(Date.now() / 1000) - 31 * 60);
      expect(await read("/api/preview/v1/pages/901", auth(old))).toEqual({ status: 401, error: "expired_token", cache: "private, no-store" });
      // A token from another environment (another secret) is just invalid.
      const foreign = (await mintPreviewToken("other-env-secret-0123456789abcdef01234567", { k: "pages", id: 901 })).token;
      expect((await read("/api/preview/v1/pages/901", auth(foreign))).error).toBe("invalid_token");
   });

   it("404 when the row was deleted after the link was made", async () => {
      const token = await tokenFor("pages", 903);
      const res = await makeWorker()("/api/preview/v1/pages/903", auth(token));
      expect(res.status).toBe(404);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
   });

   it("the public API still never serves the draft, token or not", async () => {
      const f = makeWorker();
      const token = await tokenFor("pages", 901);
      const page = await f("/api/public/v1/pages/pv-draft?locale=en", auth(token));
      expect(page.status).toBe(404);
      const post = await f("/api/public/v1/posts/pv-post?locale=ar", auth(await tokenFor("posts", 901)));
      expect(post.status).toBe(404);
      const sitemap = await (await f("/api/public/v1/sitemap")).text();
      expect(sitemap).not.toContain("pv-draft");
      expect(sitemap).not.toContain("pv-post");
   });
});

describe("home and curated list previews: drafts in their places, marked", () => {
   type Items = { key: string; draft?: true }[];
   const token = async (target: PreviewTarget, at?: number) => auth((await mintPreviewToken(SECRET, target, at)).token);
   const read = async (path: string, init?: RequestInit) => {
      const res = await makeWorker()(path, init);
      return { status: res.status, headers: res.headers, body: (await res.json()) as Record<string, unknown> };
   };
   const keys = (items: unknown) => (items as Items).map((i) => (i.draft ? `${i.key} draft` : i.key));
   beforeEach(resetFeed);

   it("home: exactly the public timeline plus its drafts; the public API and lists never have them", async () => {
      const live = await insertPost({ date: "2026-11-03T10:00:00.000Z" });
      const draftPost = await insertPost({ date: "2026-11-02T10:00:00.000Z" });
      await env.DB.prepare("INSERT INTO timeline_entries (kind, post_id, hidden, created_at, updated_at) VALUES ('post', ?1, 1, ?2, ?2)").bind(draftPost, now).run();
      const pinned = await insertVideoEntry({ ref: "h1", date: "2026-10-01T10:00:00.000Z", pin: 1 });
      const pinnedDraft = await insertVideoEntry({ ref: "h2", date: "2026-10-02T10:00:00.000Z", pin: 2, hidden: 1 });
      const old = await insertVideoEntry({ ref: "h3", date: "2001-10-02T10:00:00.000Z", hidden: 1, locale: "en" });
      await insertPost({ date: "2026-11-04T10:00:00.000Z", status: "draft" }); // an unpublished post is not on the timeline at all

      const res = await read("/api/preview/v1/home/en", await token({ k: "home", id: "en" }));
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
      expect(res.body).toMatchObject({ kind: "home", locale: "en", edit_url: "https://cms.test/timeline?locale=en" });
      const tl = res.body.timeline as { pinned: Items; items: Items; next: string | null };
      expect(keys(tl.pinned)).toEqual([`v${pinned}`, `v${pinnedDraft} draft`]);
      expect(keys(tl.items)).toEqual([`p${live}`, `p${draftPost} draft`, `v${old} draft`]);
      expect(tl.next).toBeNull();

      const pub = (await read("/api/public/v1/timeline?locale=en", await token({ k: "home", id: "en" }))).body as unknown as { pinned: Items; items: Items };
      expect(keys(pub.pinned)).toEqual([`v${pinned}`]);
      expect(keys(pub.items)).toEqual([`p${live}`]);
      // Without its drafts the preview is the public answer, item for item.
      expect({ pinned: tl.pinned.filter((i) => !i.draft), items: tl.items.filter((i) => !i.draft) }).toEqual({ pinned: pub.pinned, items: pub.items });
      // The other language has its own drafts only.
      const ar = (await read("/api/preview/v1/home/ar", await token({ k: "home", id: "ar" }))).body.timeline as { pinned: Items; items: Items };
      expect(keys(ar.items)).toEqual([]);
   });

   it("home by page: a draft with an old date is on the page it will be on", async () => {
      for (let i = 0; i < 22; i++) await insertPost({ date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString() });
      const old = await insertVideoEntry({ ref: "h4", date: "2001-01-01T00:00:00.000Z", hidden: 1 });
      const init = await token({ k: "home", id: "en" });
      const first = (await read("/api/preview/v1/home/en", init)).body.timeline as { items: Items; next: string };
      expect(first.items).toHaveLength(20);
      const second = (await read(`/api/preview/v1/home/en?before=${encodeURIComponent(first.next)}`, init)).body.timeline as { pinned: Items; items: Items; next: null };
      expect(keys(second.items).slice(-1)).toEqual([`v${old} draft`]);
      expect(second).toMatchObject({ pinned: [], next: null });
      expect((await read("/api/preview/v1/home/en?before=junk", init)).status).toBe(400);
   });

   it("a curated page comes with its list, drafts included; the public list never has them", async () => {
      await env.DB.batch([
         env.DB.prepare("DELETE FROM page_entries"),
         env.DB.prepare("DELETE FROM pages WHERE id = 910"),
         env.DB.prepare("INSERT INTO pages (id, slug, locale, title, body, status, published_at, list_kind, show_in_sitemap, created_at, updated_at) VALUES (910, 'pv-list', 'en', 'List', '', 'published', ?1, 'curated', 1, ?1, ?1)").bind(now),
      ]);
      const [a, b] = [await insertPost({ date: "2026-11-03T10:00:00.000Z" }), await insertPost({ date: "2026-11-02T10:00:00.000Z" })];
      const add = env.DB.prepare("INSERT INTO page_entries (page_id, kind, post_id, hidden, created_at, updated_at) VALUES (910, 'post', ?1, ?2, ?3, ?3)");
      await env.DB.batch([add.bind(a, 0, now), add.bind(b, 1, now)]);
      const res = await read("/api/preview/v1/pages/910", await token({ k: "pages", id: 910 }));
      expect(res.body.content).toMatchObject({ slug: "pv-list", list_kind: "curated" });
      const list = res.body.list as { items: Items };
      expect(list).toMatchObject({ pinned: [], page_number: 1, pages: 1, total: 2 });
      expect(keys(list.items)).toEqual([`p${a}`, `p${b} draft`]);
      const pub = (await read("/api/public/v1/lists/pv-list?locale=en")).body as { items: Items; total: number };
      expect(keys(pub.items)).toEqual([`p${a}`]);
      expect(pub.total).toBe(1);
      expect((await read("/api/preview/v1/pages/910?page=0", await token({ k: "pages", id: 910 }))).status).toBe(400);
      // A content page has no list.
      expect((await read("/api/preview/v1/pages/901", await token({ k: "pages", id: 901 }))).body.list).toBeUndefined();
   });

   it("refuses no token, an expired one, one for the other language or another target", async () => {
      const refused = async (path: string, init?: RequestInit) => {
         const r = await read(path, init);
         return [r.status, r.body.error, r.headers.get("cache-control")];
      };
      const invalid = [401, "invalid_token", "private, no-store"];
      expect(await refused("/api/preview/v1/home/en")).toEqual(invalid);
      expect(await refused("/api/preview/v1/home/en", auth("v1.junk.junk"))).toEqual(invalid);
      expect(await refused("/api/preview/v1/home/en", await token({ k: "home", id: "ar" }))).toEqual(invalid);
      expect(await refused("/api/preview/v1/home/en", await token({ k: "pages", id: 901 }))).toEqual(invalid);
      expect(await refused("/api/preview/v1/pages/901", await token({ k: "home", id: "en" }))).toEqual(invalid);
      expect(await refused("/api/preview/v1/home/en", await token({ k: "home", id: "en" }, Math.floor(Date.now() / 1000) - 31 * 60))).toEqual([401, "expired_token", "private, no-store"]);
      expect((await refused("/api/preview/v1/home/fr", await token({ k: "home", id: "en" })))[0]).toBe(404);
   });

   it("only an editor or admin mints a home link; signed out goes to sign in", async () => {
      const f = makeWorker();
      const as = async (role: string, id: string) => {
         const { callback } = await signIn([role], { id, email: `${id}@example.com` });
         return f("/preview/home/ar", { headers: { cookie: cookiesOf(callback) } });
      };
      const ok = await as("Moderator", "pvh-ed");
      expect(ok.status).toBe(303);
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      const to = new URL(ok.headers.get("location")!);
      expect(to.origin + to.pathname).toBe("https://www.test/preview");
      expect((await f("/api/preview/v1/home/ar", auth(to.searchParams.get("token")!))).status).toBe(200);
      expect((await as("Scholar", "pvh-writer")).status).toBe(403);
      const out = await f("/preview/home/en");
      expect(out.status).toBe(302);
      expect(out.headers.get("location")).toBe("/sso/login?return=%2Fpreview%2Fhome%2Fen");
   });
});
