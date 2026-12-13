import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { checkNow, processReleaseIndexQueue, retryDeadReleaseJobs, startBackfill } from "../../src/lib/release-notes/indexer.ts";
import { deadReleaseJobs, listReleaseEdits, listReleaseNotes, recentReleaseJobs, unreadReleaseCount } from "../../src/lib/release-notes/store.ts";
import { classifyIndexError } from "../../src/lib/release-notes/types.ts";
import { CMS, cookiesOf, makeWorker, signIn } from "./helpers.ts";

const CMS_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <updated>2026-12-12T20:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Al-Ummah-Now/AlUmmahNowCMS/releases/tag/v2026.12.12"/>
    <title>v2026.12.12</title>
    <content type="html">&lt;p&gt;Release v2026.12.12&lt;/p&gt;</content>
  </entry>
  <entry>
    <updated>2026-12-12T19:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Al-Ummah-Now/AlUmmahNowCMS/releases/tag/local-stack-abcdef123456"/>
    <title>Local-stack bundle</title>
    <content type="html">&lt;p&gt;Not a release&lt;/p&gt;</content>
  </entry>
  <entry>
    <updated>2026-12-08T13:34:10Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Al-Ummah-Now/AlUmmahNowCMS/releases/tag/v2026.12.08"/>
    <title>v2026.12.08</title>
    <content type="html">&lt;p&gt;Staff display names (&lt;a href="https://github.com/Al-Ummah-Now/AlUmmahNowCMS/pull/170"&gt;#170&lt;/a&gt;)&lt;/p&gt;</content>
  </entry>
  <entry>
    <updated>2026-01-01T10:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Al-Ummah-Now/AlUmmahNowCMS/releases/tag/v2026.01.01"/>
    <title>v2026.01.01</title>
    <content type="html">&lt;p&gt;Untracked legacy tag&lt;/p&gt;</content>
  </entry>
</feed>`;

const UI_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <updated>2026-12-11T15:00:00Z</updated>
    <link rel="alternate" type="text/html" href="https://github.com/Al-Ummah-Now/AlUmmahNowUI/releases/tag/v2026.12.11"/>
    <title>v2026.12.11</title>
    <content type="html">&lt;p&gt;Site update&lt;/p&gt;</content>
  </entry>
</feed>`;

const CMS_ASSET_12 = {
   schema: 1,
   repo: "AlUmmahNowCMS",
   tag: "v2026.12.12",
   publishedAt: "2026-12-12T20:00:00Z",
   previousTag: "v2026.12.08",
   compareUrl: "https://github.com/Al-Ummah-Now/AlUmmahNowCMS/compare/v2026.12.08...v2026.12.12",
   status: "live",
   products: [
      {
         product: "cms",
         summary: { en: "Added release notes in the CMS.", ar: "أضفنا صفحة ملاحظات الإصدار في نظام إدارة المحتوى." },
         highlights: [{ en: "Track Site and CMS updates.", ar: "متابعة تحديثات الموقع ونظام إدارة المحتوى.", kind: "new" }],
         technical: [{ pr: 180, title: "feat: release notes", url: "https://github.com/Al-Ummah-Now/AlUmmahNowCMS/pull/180", area: "admin" }],
         migrations: ["migrations/0030_release_notes.sql"],
         deployed: [{ worker: "al-ummah-now-cms", version: "ver-12" }],
      },
      {
         product: "www",
         summary: { en: "Faster article feed updates on the site.", ar: "تحديثات أسرع لخلاصة المقالات في الموقع." },
         highlights: [{ en: "Improved public feed caching.", ar: "تحسين التخزين المؤقت للخلاصة العامة.", kind: "improved" }],
         technical: [{ pr: 181, title: "perf(feed): warm head cache", url: "https://github.com/Al-Ummah-Now/AlUmmahNowCMS/pull/181", area: "feed" }],
         migrations: ["migrations/0030_release_notes.sql"],
         deployed: [{ worker: "al-ummah-now-cms", version: "ver-12" }],
      },
   ],
};

const UI_ASSET_11 = {
   schema: 1,
   repo: "AlUmmahNowUI",
   tag: "v2026.12.11",
   publishedAt: "2026-12-11T15:00:00Z",
   previousTag: "v2026.12.10",
   compareUrl: "https://github.com/Al-Ummah-Now/AlUmmahNowUI/compare/v2026.12.10...v2026.12.11",
   status: "live",
   products: [
      {
         product: "www",
         summary: { en: "Updated home page layout on www.", ar: "تحديث تصميم الصفحة الرئيسية على الموقع العام." },
         highlights: [{ en: "Refined video rail cards.", ar: "تحسين بطاقات المرئيات في الصفحة الرئيسية.", kind: "improved" }],
         technical: [{ pr: 210, title: "feat(www): refine video rail", url: "https://github.com/Al-Ummah-Now/AlUmmahNowUI/pull/210", area: "www" }],
         migrations: [],
         deployed: [{ worker: "al-ummah-now-www", version: "ver-ui-11" }],
      },
   ],
};

async function clearReleaseTables() {
   await env.DB.batch([
      env.DB.prepare("DELETE FROM release_note_edits"),
      env.DB.prepare("DELETE FROM release_notes"),
      env.DB.prepare("DELETE FROM release_index_jobs"),
      env.DB.prepare("DELETE FROM release_notes_seen"),
   ]);
}

describe("CMS release notes indexer, admin screen, edits, badge and /version.json", () => {
   beforeEach(async () => {
      await clearReleaseTables();
   });

   it("indexes both AlUmmahNowCMS and AlUmmahNowUI from Atom feeds, backfills 404 assets, and stays idempotent", async () => {
      const mockFetch = (async (input: RequestInfo | URL) => {
         const url = String(input);
         if (url.endsWith("/AlUmmahNowCMS/releases.atom")) return new Response(CMS_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowUI/releases.atom")) return new Response(UI_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowCMS/releases/download/v2026.12.12/release-notes.json")) return Response.json(CMS_ASSET_12);
         if (url.endsWith("/AlUmmahNowCMS/releases/download/v2026.12.08/release-notes.json")) return new Response("not found", { status: 404 });
         if (url.endsWith("/AlUmmahNowUI/releases/download/v2026.12.11/release-notes.json")) return Response.json(UI_ASSET_11);
         return new Response("not found", { status: 404 });
      }) as typeof fetch;

      const run1 = await checkNow(env.DB, mockFetch, new Date("2026-12-12T20:05:00Z"));
      expect(run1.succeeded).toBeGreaterThanOrEqual(5); // 2 feed jobs + 3 tag jobs
      expect(run1.dead).toBe(0);

      const all = await listReleaseNotes(env.DB);
      // local-stack-* was skipped; CMS v2026.12.12 produced cms + www; CMS v2026.12.08 backfilled from checked-in history; CMS v2026.01.01 fell back to summary_missing; UI v2026.12.11 produced www
      expect(all.length).toBe(5);
      const cms12 = all.find((x) => x.repo === "AlUmmahNowCMS" && x.tag === "v2026.12.12" && x.product === "cms")!;
      const cms08 = all.find((x) => x.repo === "AlUmmahNowCMS" && x.tag === "v2026.12.08" && x.product === "cms")!;
      const cmsLegacy = all.find((x) => x.repo === "AlUmmahNowCMS" && x.tag === "v2026.01.01" && x.product === "cms")!;
      const ui11 = all.find((x) => x.repo === "AlUmmahNowUI" && x.tag === "v2026.12.11" && x.product === "www")!;
      expect(cms12.status).toBe("live");
      expect(cms08.status).toBe("superseded");
      // Checked-in history is preferred over "Summary not written"
      expect(cms08.summary_missing).toBe(false);
      expect(cms08.summary_en).toContain("display names");
      expect(cms08.highlights.length).toBeGreaterThanOrEqual(1);
      expect(cms08.technical[0]?.pr).toBe(170);
      // Unknown tag not in checked-in history falls back cleanly to summary_missing
      expect(cmsLegacy.summary_missing).toBe(true);
      expect(ui11.status).toBe("live");

      // Idempotent second check: still exactly 5 rows
      await checkNow(env.DB, mockFetch, new Date("2026-12-12T20:10:00Z"));
      expect((await listReleaseNotes(env.DB)).length).toBe(5);
   });

   it("retries failing jobs with backoff, dead-letters after max attempts, flags Overview, and resolves when Retry succeeds", async () => {
      let shouldFail = true;
      const mockFetch = (async (input: RequestInfo | URL) => {
         const url = String(input);
         if (url.endsWith("/AlUmmahNowCMS/releases.atom")) return new Response(CMS_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowUI/releases.atom")) return new Response(UI_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowUI/releases/download/v2026.12.11/release-notes.json")) {
            if (shouldFail) return new Response("upstream error", { status: 503 });
            return Response.json(UI_ASSET_11);
         }
         if (url.endsWith("/AlUmmahNowCMS/releases/download/v2026.12.12/release-notes.json")) return Response.json(CMS_ASSET_12);
         return new Response("not found", { status: 404 });
      }) as typeof fetch;

      let t = Date.parse("2026-12-12T20:00:00Z");
      await checkNow(env.DB, mockFetch, new Date(t));
      // Drive through remaining retry attempts with advancing clock
      for (let i = 0; i < 6; i++) {
         t += 35 * 60_000;
         await processReleaseIndexQueue(env.DB, mockFetch, { limit: 10, now: new Date(t) });
      }

      const dead = await deadReleaseJobs(env.DB);
      expect(dead.total).toBe(1);
      expect(dead.items[0].repo).toBe("AlUmmahNowUI");
      expect(dead.items[0].tag).toBe("v2026.12.11");
      expect(dead.items[0].last_error).toContain("503");
      expect(dead.items[0].logs.length).toBeGreaterThanOrEqual(5);

      // Overview flags the failed release job for admins with localized reason, product name, attempts & manual-retry notice (no raw URL outside logs)
      const { callback, fetchCms } = await signIn(["Admin"], { id: "a-1", email: "admin@example.com" });
      const cookie = cookiesOf(callback);
      const ov = await fetchCms("/", { headers: { cookie } });
      expect(ov.status).toBe(200);
      const ovHtml = await ov.text();
      expect(ovHtml).toContain("data-releases-flag");
      expect(ovHtml).toContain("1 release failed to index");
      expect(ovHtml).toContain("Couldn&#39;t download release notes from GitHub (server did not respond).");
      expect(ovHtml).toContain("Automatic retries stopped. Retry manually.");
      expect(ovHtml).not.toContain("https://github.com/Al-Ummah-Now/AlUmmahNowUI/releases/download");

      // Arabic /releases failure banner and job rows localize reason, use product name + LTR tag chip, and keep raw error/repo inside View logs
      const relFailAr = await fetchCms("/releases?lang=ar", { headers: { cookie } });
      expect(relFailAr.status).toBe(200);
      const relFailArHtml = await relFailAr.text();
      expect(relFailArHtml).toContain("تعذّر تنزيل ملاحظات الإصدار (الخادم لم يستجب).");
      expect(relFailArHtml).toContain("توقّفت إعادة المحاولة التلقائية. أعد المحاولة يدويًا.");
      const flagMatch = relFailArHtml.match(/<section[^>]*data-releases-flag[\s\S]*?<\/section>/);
      expect(flagMatch?.[0]).toContain("الموقع");
      expect(flagMatch?.[0]).not.toContain("AlUmmahNowUI");
      expect(flagMatch?.[0]).not.toContain("https://");
      // Raw error and repo metadata remain available inside the LTR logs disclosure
      expect(relFailArHtml).toContain("Repository: AlUmmahNowUI | Tag: v2026.12.11");
      expect(relFailArHtml).toContain("HTTP 503");

      // Now upstream recovers and admin clicks Retry
      shouldFail = false;
      const retried = await retryDeadReleaseJobs(env.DB, mockFetch, { now: new Date(t + 60_000) });
      expect(retried.requeued).toBe(1);
      expect(retried.run.succeeded).toBe(1);
      expect((await deadReleaseJobs(env.DB)).total).toBe(0);
      const jobs = await recentReleaseJobs(env.DB);
      expect(jobs.some((j) => j.repo === "AlUmmahNowUI" && j.tag === "v2026.12.11" && j.status === "done")).toBe(true);
   });

   it("renders /releases in en and ar, tracks unread nav badge per user, audits admin edits, and preserves edits across re-index", async () => {
      const mockFetch = (async (input: RequestInfo | URL) => {
         const url = String(input);
         if (url.endsWith("/AlUmmahNowCMS/releases.atom")) return new Response(CMS_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowUI/releases.atom")) return new Response(UI_ATOM, { status: 200 });
         if (url.endsWith("/AlUmmahNowCMS/releases/download/v2026.12.12/release-notes.json")) return Response.json(CMS_ASSET_12);
         if (url.endsWith("/AlUmmahNowUI/releases/download/v2026.12.11/release-notes.json")) return Response.json(UI_ASSET_11);
         return new Response("not found", { status: 404 });
      }) as typeof fetch;

      await startBackfill(env.DB, mockFetch, new Date("2026-12-12T20:00:00Z"));
      const { callback, fetchCms } = await signIn(["Admin"], { id: "a-2", email: "admin2@example.com" });
      const cookie = cookiesOf(callback);

      // Overview shows unread badge before visiting /releases
      const ov1 = await fetchCms("/", { headers: { cookie } });
      expect(await ov1.text()).toContain("data-releases-badge");

      // Visiting /releases marks them seen and shows both Site and CMS releases + backfill notice + LTR technical block
      const relEn = await fetchCms("/releases", { headers: { cookie } });
      expect(relEn.status).toBe(200);
      const htmlEn = await relEn.text();
      expect(htmlEn).toContain('id="v2026.12.12"');
      expect(htmlEn).toContain("Summary not written");
      expect(htmlEn).toContain('class="rn-tech" dir="ltr" lang="en"');
      expect(htmlEn).toContain('name="app-version"');

      // Unread count is now 0
      const userRow = await env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind("admin2@example.com").first<{ id: number }>();
      expect(await unreadReleaseCount(env.DB, Number(userRow!.id))).toBe(0);

      // Arabic page renders localized strings, addendum status words, and RTL
      const relAr = await fetchCms("/releases?lang=ar", { headers: { cookie } });
      expect(relAr.status).toBe(200);
      const htmlAr = await relAr.text();
      expect(htmlAr).toContain('dir="rtl"');
      expect(htmlAr).toContain("ملاحظات الإصدار");
      expect(htmlAr).toContain("لم يُكتب الملخص بعد");
      expect(htmlAr).toContain("منشور");
      expect(htmlAr).toContain("حلّ محله إصدار أحدث");
      expect(htmlAr).toContain('class="rn-tech" dir="ltr" lang="en"');

      // Rolled-back release puts English rollback reason on its own LTR line labelled «السبب (بالإنجليزية)»
      await env.DB.prepare(
         "UPDATE release_notes SET status = 'rolled-back', rollback_reason = 'Cache key mismatch on Arabic search suggestions' WHERE tag = 'v2026.12.11'",
      ).run();
      const relRbAr = await fetchCms("/releases?lang=ar", { headers: { cookie } });
      const htmlRbAr = await relRbAr.text();
      expect(htmlRbAr).toContain("تم التراجع عنه");
      expect(htmlRbAr).toContain("السبب (بالإنجليزية)");
      expect(htmlRbAr).toContain('<span class="rn-ltr-line" dir="ltr" lang="en">Cache key mismatch on Arabic search suggestions</span>');

      // Admin edits summary on the backfilled release (rejects invalid Arabic, accepts valid EN+AR, writes audit row)
      const backfilled = (await listReleaseNotes(env.DB)).find((r) => r.tag === "v2026.12.08")!;
      const badEdit = await fetchCms(`/admin/api/releases/${backfilled.id}`, {
         method: "PATCH",
         headers: { cookie, "content-type": "application/json", origin: CMS },
         body: JSON.stringify({ summary_en: "Staff names shown.", summary_ar: "عرض الأسماء CMS 2", highlights: [] }),
      });
      expect(badEdit.status).toBe(400);

      const goodEdit = await fetchCms(`/admin/api/releases/${backfilled.id}`, {
         method: "PATCH",
         headers: { cookie, "content-type": "application/json", origin: CMS },
         body: JSON.stringify({
            summary_en: "Staff names now appear in revision history.",
            summary_ar: "تظهر أسماء الفريق الآن في سجل التعديلات.",
            highlights: [{ en: "Clearer history attribution.", ar: "عرض أوضح لأسماء المعدّلين في السجل.", kind: "improved" }],
         }),
      });
      expect(goodEdit.status).toBe(200);
      const edits = await listReleaseEdits(env.DB, backfilled.id);
      expect(edits.length).toBe(1);
      expect(edits[0].actor_email).toBe("admin2@example.com");

      // Re-indexing does not overwrite admin-edited summary
      await checkNow(env.DB, mockFetch, new Date("2026-12-12T20:20:00Z"));
      const afterReindex = (await listReleaseNotes(env.DB)).find((r) => r.id === backfilled.id)!;
      expect(afterReindex.summary_en).toBe("Staff names now appear in revision history.");
      expect(afterReindex.summary_missing).toBe(false);
   });

   it("classifies raw indexer errors into localized reason codes", () => {
      expect(classifyIndexError("HTTP 503 from https://github.com/...")).toBe("server_error");
      expect(classifyIndexError("HTTP 429 from https://github.com/...")).toBe("rate_limited");
      expect(classifyIndexError("Request timed out")).toBe("timeout");
      expect(classifyIndexError("fetch failed: ECONNRESET")).toBe("network");
      expect(classifyIndexError("invalid release-notes.json: unsupported schema")).toBe("invalid_asset");
      expect(classifyIndexError("something unexpected")).toBe("unknown");
   });

   it("serves /version.json without auth with no-store and configured build version", async () => {
      const fetchCms = makeWorker(undefined, { APP_VERSION: "v2026.12.12" });
      const res = await fetchCms("/version.json");
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ version: "v2026.12.12", app: "cms" });
   });
});
