/**
 * Change logs show who by name, not email (#170). The session's names (resolved at sign-in from the
 * videos profile) are stored next to actor_email in content_revisions, timeline_changes and
 * trash_events; History and Last changes show the name in the admin language, and rows written
 * before migrations/0029 (no name) keep showing the email.
 */
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { softDelete } from "../../src/lib/trash.ts";
import { CMS, cookiesOf, makeWorker, signIn } from "./helpers.ts";
import { insertPost, resetFeed } from "./feed-helpers.ts";

const json = { "content-type": "application/json" };
type Row = Record<string, unknown>;

const PROFILE = { displayName: "Yusuf Rahman", displayNameLocalized: { ar: "يوسف رحمن" } };

async function named(id: string, roles = ["Admin"], profile: Row | null = PROFILE, name?: string) {
   return cookiesOf((await signIn(roles, { id, email: `${id}@example.com`, ...(name ? { name } : {}) }, profile ? { profile } : {})).callback);
}

beforeEach(async () => {
   await resetFeed();
   await env.DB.batch(["content_revisions", "trash", "trash_events"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("who made a change, by name (#170)", () => {
   it("a page/post save stores the editor's names; History shows the name in the admin language", async () => {
      const cookie = await named("an-editor");
      const f = makeWorker();
      const res = await f("/api/data/entity/posts", { method: "POST", headers: { cookie, origin: CMS, ...json }, body: JSON.stringify({ slug: "an-a", locale: "en", title: "A", body: "x", status: "draft" }) });
      expect(res.status).toBeLessThan(300);
      const post = ((await res.json()) as { data: { id: number } }).data;
      const rev = await env.DB.prepare("SELECT actor_email, actor_name, actor_name_ar FROM content_revisions WHERE entity = 'posts' AND entity_id = ?1").bind(post.id).first();
      expect(rev).toEqual({ actor_email: "an-editor@example.com", actor_name: "Yusuf Rahman", actor_name_ar: "يوسف رحمن" });

      const en = await (await f(`/posts/${post.id}/history`, { headers: { cookie } })).text();
      expect(en).toContain('<span class="rev-w">Yusuf Rahman</span>');
      expect(en).not.toContain('<span class="rev-w">an-editor@example.com'); // the email only shows in the account menu
      const ar = await (await f(`/posts/${post.id}/history?lang=ar`, { headers: { cookie } })).text();
      expect(ar).toContain('<span class="rev-w">يوسف رحمن</span>');
   });

   it("timeline changes store the names; Last changes shows the name, legacy rows their email", async () => {
      const cookie = await named("tl-named");
      const f = makeWorker();
      const p = await insertPost({ date: "2026-11-01T10:00:00.000Z", title: "Named post" });
      expect((await f(`/admin/api/timeline/entries/p${p}`, { method: "PATCH", headers: { cookie, origin: CMS, ...json }, body: JSON.stringify({ pinned: true }) })).status).toBe(200);
      const log = await env.DB.prepare("SELECT actor_email, actor_name, actor_name_ar FROM timeline_changes ORDER BY id DESC").first();
      expect(log).toEqual({ actor_email: "tl-named@example.com", actor_name: "Yusuf Rahman", actor_name_ar: "يوسف رحمن" });
      // A row from before migration 0029: no name, shown by its email.
      await env.DB.prepare("INSERT INTO timeline_changes (action, entry_kind, entry_ref, locale, detail, actor_email, created_at) VALUES ('hide', 'post', ?1, 'en', '{}', 'old@example.com', '2026-01-01T00:00:00.000Z')")
         .bind(`p${p}`)
         .run();

      const en = await (await f("/timeline?locale=en", { headers: { cookie } })).text();
      expect(en).toContain('<span class="tl-who" dir="auto">Yusuf Rahman</span>');
      expect(en).toContain('<span class="tl-who" dir="ltr">old@example.com</span>');
      expect(en).not.toMatch(/class="tl-who"[^>]*>tl-named@example\.com/);
      const ar = await (await f("/timeline?locale=en&lang=ar", { headers: { cookie } })).text();
      expect(ar).toContain('<span class="tl-who" dir="auto">يوسف رحمن</span>');
   });

   it("an account without a name is shown by email; an email-looking name is never stored", async () => {
      const cookie = await named("no-name", ["Admin"], null, "no-name@example.com");
      const f = makeWorker();
      expect((await f("/admin/api/timeline/rebuild", { method: "POST", headers: { cookie, origin: CMS } })).status).toBe(202);
      const log = await env.DB.prepare("SELECT actor_email, actor_name, actor_name_ar FROM timeline_changes WHERE action = 'rebuild'").first();
      expect(log).toEqual({ actor_email: "no-name@example.com", actor_name: null, actor_name_ar: null });
      const html = await (await f("/timeline?locale=en", { headers: { cookie } })).text();
      expect(html).toContain('<span class="tl-who" dir="ltr">no-name@example.com</span>');
   });

   it("trash events store the names", async () => {
      const p = await insertPost({ date: "2026-11-01T10:00:00.000Z", title: "Bin me" });
      await softDelete(env as never, "posts", p, { id: 7, email: "bin@example.com", name: "Yusuf Rahman", nameAr: "يوسف رحمن" });
      const ev = await env.DB.prepare("SELECT action, actor_email, actor_name, actor_name_ar FROM trash_events").first();
      expect(ev).toEqual({ action: "delete", actor_email: "bin@example.com", actor_name: "Yusuf Rahman", actor_name_ar: "يوسف رحمن" });
   });
});
