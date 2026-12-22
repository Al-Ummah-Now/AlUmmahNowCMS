/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles read loose JSON */
/**
 * Scholar post references (docs/SCHOLARS.md §7–§8): api-videos' outbox writes a hidden ref per public
 * post on a scholar's primary channel; www lists them from the summary and reads the post itself; the
 * conversion turns existing CMS scholar posts into community posts and refs with the same slugs.
 */
import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../src/env.ts";
import { POST_FIXTURES } from "../../src/lib/post-schema.generated.ts";
import { checkConversion, planConversion, runConversion } from "../../src/lib/scholars/convert.ts";
import { isReconcileSlot, reconcileRefs } from "../../src/lib/scholars/reconcile.ts";
import { feedItems } from "../../src/lib/feed/source.ts";
import { cookiesOf, makeWorker, signIn } from "./helpers.ts";

const KEY = "internal-test-key";
const E = { ...(env as unknown as Env), VIDEOS_INTERNAL_API_KEY: KEY } as Env;
const ORIGIN = "https://cms.test";

/** api-videos as the CMS sees it: community posts by channel/id, and the conversion endpoints. */
function videos(store: Map<string, Record<string, unknown>>) {
   const conv = new Map<string, { postId: string; channelId: string; post: Record<string, unknown> }>();
   const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      if ((init?.headers as Record<string, string> | undefined)?.["X-API-Key"] !== KEY) return Response.json({ error: "unauthorized" }, { status: 401 });
      const digest = /^\/internal\/posts\/([^/]+)$/.exec(url.pathname);
      if (digest) {
         const posts = [...store.entries()].filter(([k]) => k.startsWith(`${digest[1]}/`)).map(([, p]) => ({ id: String(p.id), live: p.status === "published" && (p.visibility ?? "public") === "public", updatedAt: (p.updatedAt as string) ?? null }));
         return Response.json({ posts, complete: true });
      }
      const read = /^\/internal\/posts\/([^/]+)\/([^/]+)$/.exec(url.pathname);
      if (read) {
         const p = store.get(`${read[1]}/${read[2]}`);
         return p && p.status === "published" ? Response.json({ post: p }) : Response.json({ error: "not_found" }, { status: 404 });
      }
      const c = /^\/internal\/scholars\/([^/]+)\/posts\/([^/]+)$/.exec(url.pathname);
      if (c && init?.method === "PUT") {
         const b = JSON.parse(String(init.body)) as Record<string, any>;
         const prev = conv.get(c[2]);
         const postId = prev?.postId ?? `cp-${c[2]}`;
         const post = { id: postId, channelId: b.channelId, type: b.kind, status: b.status, visibility: "public", locale: b.locale, title: b.title, slides: b.slides, article: b.article ? { ...b.article, coverUrl: b.article.cover?.url ?? null, url: b.www.url, locale: b.locale, externalId: c[2] } : undefined, www: b.www, createdAt: b.publishedAt };
         conv.set(c[2], { postId, channelId: b.channelId, post });
         store.set(`${b.channelId}/${postId}`, post);
         return Response.json({ postId, channelId: b.channelId, created: !prev, upgraded: false, post });
      }
      if (c) {
         const got = conv.get(c[2]);
         return got ? Response.json(got) : Response.json({ error: "not_found" }, { status: 404 });
      }
      return new Response("nf", { status: 404 });
   }) as typeof fetch;
   return { fetchImpl, conv };
}

async function scholar(sub: string, slug: string, channel: string | null) {
   const at = new Date().toISOString();
   await env.DB.prepare(
      "INSERT INTO scholars (sso_sub, slug, name_en, channel_ids, primary_channel_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6) ON CONFLICT (sso_sub) DO UPDATE SET primary_channel_id = excluded.primary_channel_id",
   )
      .bind(sub, slug, `Name ${slug}`, JSON.stringify(channel ? [channel] : []), channel, at)
      .run();
}

const refs = (store: Map<string, Record<string, unknown>>) =>
   makeWorker((url, init) => videos(store).fetchImpl(url, init), { VIDEOS_INTERNAL_API_KEY: KEY } as never);

async function put(f: ReturnType<typeof makeWorker>, post: Record<string, unknown>, key = KEY) {
   return f(`/internal/refs/${String(post.id)}`, { method: "PUT", headers: { "X-API-Key": key, "content-type": "application/json" }, body: JSON.stringify({ channelId: post.channelId, post }) });
}

afterEach(() => {
   vi.unstubAllGlobals();
});

beforeEach(async () => {
   await env.DB.batch(["feed_dirty", "timeline_changes"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("the reference outbox (/internal/refs)", () => {
   it("refuses a missing or wrong key", async () => {
      const f = refs(new Map());
      const post = { ...POST_FIXTURES.text, id: "p-auth", channelId: "ch-auth" };
      expect((await put(f, post, "")).status).toBe(401);
      expect((await put(f, post, "nope")).status).toBe(401);
   });

   it("ignores channels that are no scholar's primary channel", async () => {
      const f = refs(new Map());
      const res = await put(f, { ...POST_FIXTURES.text, id: "p-other", channelId: "ch-nobody" });
      expect(await res.json()).toEqual({ status: "ignored" });
      expect(await env.DB.prepare("SELECT 1 FROM posts WHERE ref_post_id = 'p-other'").first()).toBeNull();
   });

   it("creates one ref per post, keeps its slug, follows edits, drafts it on delete; www reads the post", async () => {
      await scholar("sch-ref", "ref-scholar", "ch-ref");
      const store = new Map<string, Record<string, unknown>>();
      const f = refs(store);
      const post = { ...POST_FIXTURES.article, id: "p-art", channelId: "ch-ref", article: { ...POST_FIXTURES.article.article!, title: "On Patience Today" } };
      store.set("ch-ref/p-art", post);
      const first = (await (await put(f, post)).json()) as Record<string, unknown>;
      expect(first).toMatchObject({ status: "ok", slug: "on-patience-today", locale: "en", url: "https://www.test/en/articles/on-patience-today/", created: true });
      const row = await env.DB.prepare("SELECT * FROM posts WHERE ref_post_id = 'p-art'").first<Record<string, unknown>>();
      expect(row).toMatchObject({ kind: "article", author_sub: "sch-ref", ref_channel_id: "ch-ref", body: "", status: "published", featured_at: null });

      // An edit in Studio: same ref, same slug, new title and summary.
      const edited = { ...post, article: { ...post.article, title: "Renamed" } };
      store.set("ch-ref/p-art", edited);
      expect(await (await put(f, edited)).json()).toMatchObject({ slug: "on-patience-today", created: false });
      expect(await env.DB.prepare("SELECT title, slug FROM posts WHERE ref_post_id = 'p-art'").first()).toEqual({ title: "Renamed", slug: "on-patience-today" });

      // www: the post page reads the community post (body, community fields); lists use the summary.
      // (The public API calls api-videos with the Worker's own fetch.)
      vi.stubGlobal("fetch", videos(store).fetchImpl);
      const pub = refs(store);
      const page = (await (await pub("/api/public/v1/posts/on-patience-today?locale=en")).json()) as Record<string, any>;
      expect(page).toMatchObject({ kind: "article", body: post.article.body, ref: { post_id: "p-art", channel_id: "ch-ref" }, community: { id: "p-art", type: "article" } });
      const scholarPage = JSON.stringify(await (await pub("/api/public/v1/scholars/ref-scholar?locale=en")).json());
      expect(scholarPage).toContain("on-patience-today");
      // Not on the main site until featured (SS8: editors decide).
      expect(JSON.stringify(await (await pub("/api/public/v1/posts?locale=en&limit=20")).json())).not.toContain("on-patience-today");

      // Gone from the channel (deleted or no longer public): drafted; the address answers 404.
      const del = await f("/internal/refs/p-art?channelId=ch-ref", { method: "DELETE", headers: { "X-API-Key": KEY } });
      expect(await del.json()).toEqual({ status: "ok" });
      expect((await pub("/api/public/v1/posts/on-patience-today?locale=en")).status).toBe(404);
      // Published again: the same address comes back.
      expect(await (await put(f, edited)).json()).toMatchObject({ slug: "on-patience-today", created: false });
   });

   it("every kind gets a summary; a featured poll is on the home timeline with its options", async () => {
      await scholar("sch-poll", "poll-scholar", "ch-poll");
      const store = new Map<string, Record<string, unknown>>();
      const f = refs(store);
      for (const kind of Object.keys(POST_FIXTURES) as (keyof typeof POST_FIXTURES)[]) {
         const p = { ...POST_FIXTURES[kind], id: `p-${kind}`, channelId: "ch-poll" };
         expect(((await (await put(f, p)).json()) as { status: string }).status, kind).toBe("ok");
      }
      const poll = await env.DB.prepare("SELECT id, kind, title FROM posts WHERE ref_post_id = 'p-poll'").first<Record<string, unknown>>();
      expect(poll).toMatchObject({ kind: "poll", title: "Which day suits you?" });
      const gif = await env.DB.prepare("SELECT title FROM posts WHERE ref_post_id = 'p-gif'").first<{ title: string }>();
      expect(gif!.title).toContain("Name poll-scholar");
      const { callback } = await signIn(["Admin"], { id: "ad-poll", email: "ad-poll@example.com" });
      const ed = makeWorker();
      const r = await ed(`/admin/api/featuring/posts/${poll!.id}`, { method: "POST", headers: { cookie: cookiesOf(callback), origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify({ on: true }) });
      expect(r.status).toBe(200);
      const items = await feedItems(E, "en", { pinned: false, limit: 50 });
      const item = items.find((i) => JSON.stringify(i).includes("p-poll")) as Record<string, any> | undefined;
      expect(item?.post).toMatchObject({ kind: "poll", v2: { poll: { question: "Which day suits you?", options: [{ id: "option-0", text: "Friday" }, { id: "option-1", text: "Saturday" }] } } });
   });

   it("leaves a not-yet-converted CMS article mirror alone", async () => {
      await scholar("sch-mir", "mir-scholar", "ch-mir");
      const at = new Date().toISOString();
      const row = await env.DB.prepare("INSERT INTO posts (slug, locale, title, body, status, kind, author_sub, community_post_id, created_at, updated_at) VALUES ('mirror-a', 'en', 'Mirror', 'Body', 'published', 'article', 'sch-mir', 'cp-m', ?1, ?1) RETURNING id").bind(at).first<{ id: number }>();
      const f = refs(new Map());
      const mirror = { ...POST_FIXTURES.article, id: "cp-m", channelId: "ch-mir", article: { title: "Mirror", excerpt: null, coverUrl: null, url: "https://www.test/en/articles/mirror-a/", locale: "en", externalId: `cms-${row!.id}` } };
      expect(await (await put(f, mirror)).json()).toEqual({ status: "ignored" });
      expect(await env.DB.prepare("SELECT ref_post_id, body FROM posts WHERE id = ?1").bind(row!.id).first()).toEqual({ ref_post_id: null, body: "Body" });
   });
});

describe("the conversion (docs/SCHOLARS.md §8)", () => {
   it("plans, converts with the same slugs, keeps featuring, and the check finds no difference", async () => {
      await scholar("sch-conv", "conv-scholar", "ch-conv");
      await scholar("sch-lone", "lone-scholar", null);
      const at = new Date().toISOString();
      const ins = (slug: string, sub: string, extra = "") =>
         env.DB.prepare(`INSERT INTO posts (slug, locale, title, excerpt, body, status, kind, author_sub, created_at, updated_at, published_at${extra ? ", featured_at, community_post_id" : ""}) VALUES (?1, 'en', ?2, 'Short', '## Hi\n\nThe body.', 'published', 'article', ?3, ?4, ?4, ?4${extra ? ", ?4, 'cp-old'" : ""}) RETURNING id`)
            .bind(slug, `Title ${slug}`, sub, at)
            .first<{ id: number }>();
      const art = (await ins("conv-article", "sch-conv", "featured"))!.id;
      const lone = (await ins("conv-lone", "sch-lone"))!.id;
      const plan = await planConversion(E);
      const mine = plan.items.filter((i) => i.id === art || i.id === lone);
      expect(mine.find((i) => i.id === art)).toMatchObject({ kind: "article", mirror: true, featured: true, channel_id: "ch-conv", skip: null });
      expect(mine.find((i) => i.id === lone)).toMatchObject({ skip: "no_channel" });

      const store = new Map<string, Record<string, unknown>>();
      const v = videos(store);
      const res = await runConversion(E, { ids: [art, lone], fetch: v.fetchImpl });
      expect(res.converted.map((c) => c.id)).toEqual([art]);
      expect(res.skipped).toEqual([{ id: lone, reason: "no_channel" }]);
      const row = await env.DB.prepare("SELECT slug, body, ref_post_id, ref_channel_id, kind, featured_at FROM posts WHERE id = ?1").bind(art).first<Record<string, unknown>>();
      expect(row).toMatchObject({ slug: "conv-article", body: "", ref_post_id: `cp-cms-${art}`, ref_channel_id: "ch-conv", kind: "article" });
      expect(row!.featured_at).not.toBeNull();
      const sent = v.conv.get(`cms-${art}`)!.post as Record<string, any>;
      expect(sent.article).toMatchObject({ title: "Title conv-article", body: "## Hi\n\nThe body.", excerpt: "Short" });
      expect(sent.www).toEqual({ url: "https://www.test/en/articles/conv-article/", slug: "conv-article", locale: "en" });
      // The rollback copy is in the history.
      expect(await env.DB.prepare("SELECT actor_email FROM content_revisions WHERE entity = 'posts' AND entity_id = ?1 ORDER BY version DESC LIMIT 1").bind(art).first()).toEqual({ actor_email: "system:scholar-conversion" });
      // Running again converts nothing new.
      expect((await runConversion(E, { ids: [art], fetch: v.fetchImpl })).converted).toEqual([]);

      const check = await checkConversion(E, { ids: [art], fetch: v.fetchImpl });
      expect(check.items).toEqual([{ id: art, post_id: `cp-cms-${art}`, ok: true, diffs: [] }]);
      // A body changed behind the conversion's back is reported.
      sent.article.body = "Something else";
      expect((await checkConversion(E, { ids: [art], fetch: v.fetchImpl })).items[0]!.diffs.join()).toContain("body hash");
   });
});

describe("staff screens", () => {
   it("the Posts list hides references; a ref's editor links to www and Studio instead", async () => {
      await scholar("sch-list", "list-scholar", "ch-list");
      const f = refs(new Map());
      await put(f, { ...POST_FIXTURES.text, id: "p-list", channelId: "ch-list", content: "Hidden from the posts list" });
      const id = (await env.DB.prepare("SELECT id FROM posts WHERE ref_post_id = 'p-list'").first<{ id: number }>())!.id;
      const { callback } = await signIn(["Admin"], { id: "ad-list", email: "ad-list@example.com" });
      const cookie = cookiesOf(callback);
      const w = makeWorker();
      const list = await (await w("/posts?q=Hidden", { headers: { cookie } })).text();
      expect(list).not.toContain("Hidden from the posts list");
      const editor = await (await w(`/posts/${id}`, { headers: { cookie } })).text();
      expect(editor).toContain('data-ref-post="p-list"');
      expect(editor).toContain("https://videos.test/en/settings/channel/ch-list/community");
   });
});

describe("the nightly reference check (#1217)", () => {
   it("creates missing refs, refreshes stale ones, drafts refs of gone or hidden posts; nothing else", async () => {
      await scholar("sch-rec", "rec-scholar", "ch-rec");
      const store = new Map<string, Record<string, unknown>>();
      const v = videos(store);
      const f = refs(store);
      const old = "2026-11-01T00:00:00.000Z";
      const mk = (id: string, extra: Record<string, unknown> = {}) => ({ ...POST_FIXTURES.text, id, channelId: "ch-rec", content: `Post ${id}`, updatedAt: old, ...extra });
      // In step: a ref exists and is newer than the post.
      store.set("ch-rec/r-ok", mk("r-ok"));
      await put(f, mk("r-ok"));
      // Missed by the outbox: no ref yet.
      store.set("ch-rec/r-missing", mk("r-missing"));
      // Edited after its ref was written (the edit's message was lost).
      await put(f, mk("r-stale", { content: "Old text" }));
      await new Promise((r) => setTimeout(r, 5));
      store.set("ch-rec/r-stale", mk("r-stale", { content: "New text", updatedAt: new Date().toISOString() }));
      // Made members-only, and deleted outright: their refs must leave www.
      await put(f, mk("r-members"));
      store.set("ch-rec/r-members", mk("r-members", { visibility: "members" }));
      await put(f, mk("r-gone"));

      // (Other tests' scholars share this database: only this channel's outcome is asserted.)
      const r = await reconcileRefs(E, { fetch: v.fetchImpl });
      expect(r.upserted).toBeGreaterThanOrEqual(2);
      expect(r.removed).toBeGreaterThanOrEqual(2);
      expect(r.capped).toBe(false);
      const st = async (id: string) => (await env.DB.prepare("SELECT status, excerpt FROM posts WHERE ref_post_id = ?1").bind(id).first<{ status: string; excerpt: string }>()) ?? null;
      expect((await st("r-missing"))?.status).toBe("published");
      expect((await st("r-stale"))?.excerpt).toBe("New text");
      expect((await st("r-members"))?.status).toBe("draft");
      expect((await st("r-gone"))?.status).toBe("draft");
      expect((await st("r-ok"))?.status).toBe("published");
      // In step now: a second run changes nothing here.
      const before = await env.DB.prepare("SELECT ref_post_id, status, updated_at FROM posts WHERE ref_channel_id = 'ch-rec' ORDER BY ref_post_id").all();
      await reconcileRefs(E, { fetch: v.fetchImpl });
      expect((await env.DB.prepare("SELECT ref_post_id, status, updated_at FROM posts WHERE ref_channel_id = 'ch-rec' ORDER BY ref_post_id").all()).results).toEqual(before.results);
   });

   it("an api-videos without the digest route changes nothing", async () => {
      await scholar("sch-old", "old-scholar", "ch-old");
      const store = new Map<string, Record<string, unknown>>();
      await put(refs(store), { ...POST_FIXTURES.text, id: "r-old", channelId: "ch-old" });
      const bare404 = (async (input: RequestInfo | URL) => {
         const url = new URL(String(input instanceof Request ? input.url : input));
         return /^\/internal\/posts\/[^/]+$/.test(url.pathname) ? new Response("404 Not Found", { status: 404 }) : videos(store).fetchImpl(input);
      }) as typeof fetch;
      await reconcileRefs(E, { fetch: bare404 });
      expect(await env.DB.prepare("SELECT status FROM posts WHERE ref_post_id = 'r-old'").first()).toEqual({ status: "published" });
   });

   it("runs once a night: the 03:00 UTC run of the 30-minute cron", () => {
      expect(isReconcileSlot(Date.parse("2026-11-14T03:00:00Z"))).toBe(true);
      expect(isReconcileSlot(Date.parse("2026-11-14T03:30:00Z"))).toBe(false);
      expect(isReconcileSlot(Date.parse("2026-11-14T15:00:00Z"))).toBe(false);
   });
});

describe("Add to page from the Scholar posts list", () => {
   it("suggests curated list pages per language (with content before typing), adds a ref to one, and the page lists it", async () => {
      await scholar("sch-atp", "atp-scholar", "ch-atp");
      const at = new Date().toISOString();
      const mkPage = (slug: string, locale: string, kind: string | null) =>
         env.DB.prepare("INSERT INTO pages (slug, locale, title, body, status, published_at, list_kind, created_at, updated_at) VALUES (?1, ?2, ?3, '', 'published', ?4, ?5, ?4, ?4) RETURNING id")
            .bind(slug, locale, `Page ${slug}`, at, kind)
            .first<{ id: number }>();
      const en = (await mkPage("atp-list-en", "en", "curated"))!.id;
      await mkPage("atp-list-ar", "ar", "curated");
      await mkPage("atp-content-en", "en", null);
      const f = refs(new Map());
      await put(f, { ...POST_FIXTURES.poll, id: "p-atp", channelId: "ch-atp" });
      const refId = (await env.DB.prepare("SELECT id FROM posts WHERE ref_post_id = 'p-atp'").first<{ id: number }>())!.id;

      const { callback } = await signIn(["Moderator"], { id: "ed-atp", email: "ed-atp@example.com" });
      const cookie = cookiesOf(callback);
      const w = makeWorker();
      const call = (method: string, path: string, body?: unknown) =>
         w(path, { method, headers: { cookie, origin: ORIGIN, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });

      // The picker: curated list pages of the post's language only, before anything is typed too
      const sug = (await (await call("GET", "/admin/api/suggest?kind=list-pages&locale=en")).json()) as { items: { id: string; secondary: string }[] };
      expect(sug.items.map((i) => i.secondary)).toContain("/atp-list-en");
      expect(sug.items.map((i) => i.secondary)).not.toContain("/atp-list-ar");
      expect(sug.items.map((i) => i.secondary)).not.toContain("/atp-content-en");
      const typed = (await (await call("GET", "/admin/api/suggest?kind=list-pages&locale=en&q=atp-list")).json()) as { items: { id: string }[] };
      expect(typed.items.map((i) => Number(i.id))).toContain(en);

      // The Featuring screen: an "Add to page" button per post and a dialog per language
      const screen = await (await w("/featuring?q=Which%20day", { headers: { cookie } })).text();
      expect(screen).toContain(`data-add-to-page="${refId}"`);
      expect(screen).toContain('id="add-to-page-en"');
      expect(screen).toContain('id="add-to-page-ar"');
      expect(screen).toContain('data-ac="list-pages"');

      // What the dialog does: the list's own endpoint, as a draft; published there, the public list has the scholar post
      expect((await call("POST", `/admin/api/lists/${en}/posts/${refId}`, { on: true })).status).toBe(200);
      expect(await (await makeWorker()("/api/public/v1/lists/atp-list-en?locale=en")).json()).toMatchObject({ items: [], total: 0 });
      expect((await call("PATCH", `/admin/api/lists/${en}/entries/p${refId}`, { hidden: false })).status).toBe(200);
      const list = (await (await makeWorker()("/api/public/v1/lists/atp-list-en?locale=en")).json()) as { items: { post?: { kind?: string; ref?: { post_id: string } } }[] };
      expect(list.items.some((i) => i.post?.ref?.post_id === "p-atp" && i.post.kind === "poll")).toBe(true);
   });

   it("a writer gets no list-page suggestions", async () => {
      const { callback } = await signIn(["Scholar"], { id: "wr-atp", email: "wr-atp@example.com" });
      const res = await makeWorker()("/admin/api/suggest?kind=list-pages&locale=en", { headers: { cookie: cookiesOf(callback) } });
      expect(res.status).toBe(403);
   });
});
