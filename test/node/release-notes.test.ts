import { describe, expect, it } from "vitest";
import {
   arabicChangeCount,
   buildCmsReleaseNotes,
   classifyCmsPath,
   cleanEnglishNote,
   highlightFromPull,
   isValidArabicSentence,
   markReleaseRolledBack,
   renderReleaseMarkdown,
   toArabicDigits,
} from "../../scripts/release/release-notes.ts";

describe("CMS release notes generator (AUN-RELEASE-NOTES §1)", () => {
   it("splits touched files into cms, www, and shared products", () => {
      expect(classifyCmsPath("src/admin/screens/overview.tsx")).toEqual([{ product: "cms", area: "admin" }]);
      expect(classifyCmsPath("src/routes/public-api.ts")).toEqual([{ product: "www", area: "public-api" }]);
      expect(classifyCmsPath("src/lib/feed/jobs.ts").map((x) => x.product)).toEqual(["www", "cms"]);
      expect(classifyCmsPath("migrations/0030_release_notes.sql").map((x) => x.product)).toEqual(["cms", "www"]);
      expect(classifyCmsPath("src/schema.ts").map((x) => x.product)).toEqual(["cms", "www"]);
   });

   it("builds schema v1 notes with both cms and www entries when shared/www files change", () => {
      const notes = buildCmsReleaseNotes({
         tag: "v2026.12.12",
         previousTag: "v2026.12.08",
         publishedAt: "2026-12-12T20:00:00Z",
         pulls: [
            {
               number: 180,
               title: "feat(admin): add release notes screen (#180)",
               body: "Release note (en): Added a release notes page in the CMS.\nRelease note (ar): أضفنا صفحة لملاحظات الإصدار في نظام إدارة المحتوى.",
               files: ["src/admin/screens/releases.tsx"],
            },
            {
               number: 181,
               title: "fix(public-api): speed up article search",
               body: "Release note (en): Faster article search on the public site.\nRelease note (ar): تحسين سرعة البحث في المقالات على الموقع العام.",
               files: ["src/routes/public-api.ts"],
            },
            {
               number: 182,
               title: "feat(feed): include card posts in home timeline",
               body: "",
               files: ["src/lib/feed/source.ts"],
            },
         ],
         migrations: ["migrations/0030_release_notes.sql"],
         deployed: [{ worker: "al-ummah-now-cms", version: "ver-abc" }],
      });

      expect(notes.schema).toBe(1);
      expect(notes.repo).toBe("AlUmmahNowCMS");
      expect(notes.compareUrl).toBe("https://github.com/Al-Ummah-Now/AlUmmahNowCMS/compare/v2026.12.08...v2026.12.12");
      expect(notes.products.map((p) => p.product)).toEqual(["cms", "www"]);

      const cms = notes.products.find((p) => p.product === "cms")!;
      expect(cms.technical.map((t) => t.pr)).toEqual([180, 182]);
      expect(cms.highlights[0]).toEqual({
         en: "Added a release notes page in the CMS.",
         ar: "أضفنا صفحة لملاحظات الإصدار في نظام إدارة المحتوى.",
         kind: "new",
      });
      expect(cms.migrations).toEqual(["migrations/0030_release_notes.sql"]);
      expect(cms.deployed).toEqual([{ worker: "al-ummah-now-cms", version: "ver-abc" }]);

      const www = notes.products.find((p) => p.product === "www")!;
      expect(www.technical.map((t) => t.pr)).toEqual([181, 182]);
      expect(www.highlights[0].ar).toBe("تحسين سرعة البحث في المقالات على الموقع العام.");
   });

   it("omits www product when a CMS tag only touches admin-internal files", () => {
      const notes = buildCmsReleaseNotes({
         tag: "v2026.12.12.2",
         previousTag: "v2026.12.12",
         publishedAt: "2026-12-12T21:00:00Z",
         pulls: [
            {
               number: 183,
               title: "fix(admin): align toolbar spacing",
               body: "",
               files: ["src/admin/ui/styles.ts"],
            },
         ],
         migrations: [],
         deployed: [{ worker: "al-ummah-now-cms", version: "ver-def" }],
      });
      expect(notes.products.map((p) => p.product)).toEqual(["cms"]);
   });

   it("redacts security PRs to plain wording with no vulnerability details", () => {
      const notes = buildCmsReleaseNotes({
         tag: "v2026.12.12.3",
         previousTag: "v2026.12.12.2",
         publishedAt: "2026-12-12T22:00:00Z",
         pulls: [
            {
               number: 184,
               title: "sec(sso): prevent CSRF bypass in callback state",
               body: "Details about CVE and token forging exploit...",
               files: ["src/routes/sso.ts"],
               labels: ["security"],
            },
         ],
         migrations: [],
         deployed: [],
      });
      const cms = notes.products[0];
      expect(cms.highlights).toEqual([{ en: "Security fix", ar: "إصلاح أمني", kind: "security" }]);
      expect(cms.technical[0].title).toBe("Security fix");
      expect(JSON.stringify(notes)).not.toContain("CSRF");
      expect(JSON.stringify(notes)).not.toContain("CVE");
   });

   it("enforces Arabic rules: rejects Latin, ASCII digits, middle dot, and فيديو", () => {
      expect(isValidArabicSentence("تحديث عرض المرئيات في الصفحة الرئيسية.")).toBe(true);
      expect(isValidArabicSentence("تحديث عرض CMS هنا")).toBe(false);
      expect(isValidArabicSentence("إصلاح 3 مشكلات")).toBe(false);
      expect(isValidArabicSentence("تحديث · إصلاح")).toBe(false);
      expect(isValidArabicSentence("إضافة فيديو جديد")).toBe(false);

      const h = highlightFromPull({
         number: 185,
         title: "feat: add video picker",
         body: "Release note (ar): إضافة فيديو جديد 2",
         files: ["src/routes/picker.ts"],
      });
      expect(h.ar).toBe("تتوفر مزايا جديدة.");
      expect(cleanEnglishNote("feat(editor): add draft preview (#42)")).toBe("Add draft preview.");
   });

   it("formats Arabic plurals and Eastern Arabic digits properly", () => {
      expect(toArabicDigits(2026)).toBe("٢٠٢٦");
      expect(arabicChangeCount(1)).toBe("تغيير واحد");
      expect(arabicChangeCount(2)).toBe("تغييران");
      expect(arabicChangeCount(5)).toBe("٥ تغييرات");
      expect(arabicChangeCount(14)).toBe("١٤ تغييرًا");
      expect(arabicChangeCount(100)).toBe("١٠٠ تغيير");
   });

   it("marks a release rolled back and renders readable markdown", () => {
      const notes = buildCmsReleaseNotes({
         tag: "v2026.12.12",
         previousTag: "v2026.12.08",
         publishedAt: "2026-12-12T20:00:00Z",
         pulls: [{ number: 180, title: "feat: new page", body: "", files: ["src/admin/routes.tsx"] }],
         migrations: [],
         deployed: [{ worker: "al-ummah-now-cms", version: "ver-1" }],
      });
      const rolled = markReleaseRolledBack(notes, {
         at: "2026-12-12T20:30:00Z",
         reason: "elevated 500s",
         actor: "meywd",
         targetVersion: "ver-0",
         runUrl: "https://github.com/Al-Ummah-Now/AlUmmahNowCMS/actions/runs/999",
      });
      expect(rolled.status).toBe("rolled-back");
      expect(rolled.rollbackUrl).toBe("https://github.com/Al-Ummah-Now/AlUmmahNowCMS/actions/runs/999");

      const md = renderReleaseMarkdown(rolled);
      expect(md).toContain("**Rolled back**");
      expect(md).toContain("elevated 500s");
      expect(md).toContain("[Rollback run](https://github.com/Al-Ummah-Now/AlUmmahNowCMS/actions/runs/999)");
      expect(md).toContain("[#180](https://github.com/Al-Ummah-Now/AlUmmahNowCMS/pull/180)");
      expect(md).toContain("Deployed al-ummah-now-cms");
   });
});
