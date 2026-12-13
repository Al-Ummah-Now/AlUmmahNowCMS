import { describe, expect, it } from "vitest";
import { isCmsProductPath, validatePrReleaseNote } from "../../scripts/release/check-pr-release-note.ts";
import {
   arabicChangeCount,
   buildCmsReleaseNotes,
   classifyCmsPath,
   cleanEnglishNote,
   highlightFromPull,
   isValidArabicSentence,
   markReleaseRolledBack,
   parseReleaseNoteLines,
   renderReleaseMarkdown,
   toArabicDigits,
} from "../../scripts/release/release-notes.ts";
import { RELEASE_HISTORY } from "../../src/lib/release-notes/history.ts";
import { HIGHLIGHT_KINDS, isReleaseProduct, isReleaseTag, isValidArabicReleaseText } from "../../src/lib/release-notes/types.ts";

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
      expect(h?.ar).toBe("تتوفر مزايا جديدة.");
      expect(cleanEnglishNote("feat(editor): add draft preview (#42)")).toBe("Add draft preview.");
   });

   it("skips Release note: none and Dependabot PRs, prefers feat notes, and omits generic filler when real notes exist", () => {
      const notes = buildCmsReleaseNotes({
         tag: "v2026.12.14",
         previousTag: "v2026.12.12",
         publishedAt: "2026-12-14T12:00:00Z",
         pulls: [
            {
               number: 201,
               title: "chore(deps): bump vitest",
               body: "",
               author: "dependabot[bot]",
               files: ["package-lock.json"],
            },
            {
               number: 202,
               title: "refactor(admin): tidy helper types",
               body: "Release note: none",
               files: ["src/admin/ui/layout.tsx"],
            },
            {
               number: 203,
               title: "fix(admin): adjust button spacing",
               body: "Release note: Fixed toolbar spacing on narrow screens.\nRelease note (ar): إصلاح تباعد شريط الأدوات على الشاشات الضيقة.",
               files: ["src/admin/ui/styles.ts"],
            },
            {
               number: 204,
               title: "feat(admin): add release-note enforcement",
               body: "Release note: Every product release now includes plain English and Arabic notes.\nRelease note (ar): يتضمن كل إصدار الآن ملخصات واضحة بالعربية والإنجليزية.",
               files: ["src/admin/screens/releases.tsx"],
            },
            {
               number: 205,
               title: "chore(admin): uncurated follow-up",
               body: "",
               files: ["src/admin/i18n.ts"],
            },
         ],
         migrations: [],
         deployed: [],
      });

      const cms = notes.products.find((p) => p.product === "cms")!;
      // Dependabot (#201), none (#202), and uncurated filler (#205) are excluded from highlights; feat (#204) comes first
      expect(cms.highlights).toEqual([
         {
            en: "Every product release now includes plain English and Arabic notes.",
            ar: "يتضمن كل إصدار الآن ملخصات واضحة بالعربية والإنجليزية.",
            kind: "new",
         },
         {
            en: "Fixed toolbar spacing on narrow screens.",
            ar: "إصلاح تباعد شريط الأدوات على الشاشات الضيقة.",
            kind: "fixed",
         },
      ]);
      expect(cms.summary.en.startsWith("Every product release now includes plain English and Arabic notes.")).toBe(true);
      expect(cms.summary.ar.startsWith("يتضمن كل إصدار الآن ملخصات واضحة بالعربية والإنجليزية.")).toBe(true);
      expect(cms.summary.ar).not.toContain("يتضمن هذا التحديث تحسينات.");
      expect(highlightFromPull({ number: 206, title: "chore: internal", body: "Release note: none", files: ["src/index.ts"] })).toBeNull();
      expect(parseReleaseNoteLines("<!-- Release note: none -->\nRelease note: Real note.\nRelease note (ar): ملاحظة حقيقية.")).toEqual({
         kind: "note",
         en: "Real note.",
         ar: "ملاحظة حقيقية.",
      });
   });

   it("validates PR body release-note enforcement rules (AUN-928)", () => {
      expect(isCmsProductPath("src/admin/screens/releases.tsx")).toBe(true);
      expect(isCmsProductPath("migrations/0030_release_notes.sql")).toBe(true);
      expect(isCmsProductPath("docs/RELEASE_NOTES.md")).toBe(false);
      expect(isCmsProductPath(".github/workflows/ci.yml")).toBe(false);
      expect(isCmsProductPath("test/node/release-notes.test.ts")).toBe(false);

      // Dependabot counts as none
      expect(validatePrReleaseNote({ author: "dependabot[bot]", body: "", files: ["package-lock.json"] })).toEqual({
         ok: true,
         mode: "dependabot",
         errors: [],
      });

      // Non-product PR passes without lines
      expect(validatePrReleaseNote({ author: "meywd", body: "Docs update", files: ["docs/RELEASE_NOTES.md"] })).toEqual({
         ok: true,
         mode: "non-product",
         errors: [],
      });

      // Internal-only product PR passes with `Release note: none`
      expect(validatePrReleaseNote({ author: "meywd", body: "Release note: none", files: ["src/index.ts"] })).toEqual({
         ok: true,
         mode: "none",
         errors: [],
      });

      // Product PR with valid EN + AR passes
      expect(
         validatePrReleaseNote({
            author: "meywd",
            body: "Release note: Added search filters for release notes.\nRelease note (ar): أضفنا عوامل تصفية للبحث في ملاحظات الإصدار.",
            files: ["src/admin/screens/releases.tsx"],
         }),
      ).toEqual({ ok: true, mode: "note", errors: [] });

      // Missing lines on product PR fails
      const missing = validatePrReleaseNote({
         author: "meywd",
         body: "<!-- Release note: none -->\n## What\nChanged stuff.",
         files: ["src/admin/screens/releases.tsx"],
      });
      expect(missing.ok).toBe(false);

      // Arabic with Latin or ASCII digits or فيديو fails
      const badAr = validatePrReleaseNote({
         author: "meywd",
         body: "Release note: Improved video list.\nRelease note (ar): تحسين قائمة فيديو 2 في CMS.",
         files: ["src/admin/screens/releases.tsx"],
      });
      expect(badAr.ok).toBe(false);
   });

   it("validates every entry in checked-in release history against schema and Arabic rules", () => {
      const cmsTags = Object.keys(RELEASE_HISTORY.AlUmmahNowCMS);
      const uiTags = Object.keys(RELEASE_HISTORY.AlUmmahNowUI);
      expect(cmsTags.length).toBeGreaterThanOrEqual(50);
      expect(uiTags.length).toBeGreaterThanOrEqual(60);

      for (const [repo, tags] of Object.entries(RELEASE_HISTORY)) {
         for (const [tag, entry] of Object.entries(tags)) {
            expect(isReleaseTag(tag), `${repo} ${tag} should be a valid tag`).toBe(true);
            expect(entry.products.length, `${repo} ${tag} must have at least 1 product`).toBeGreaterThanOrEqual(1);
            for (const p of entry.products) {
               expect(isReleaseProduct(p.product), `${repo} ${tag} product`).toBe(true);
               expect(p.summary.en.trim().length, `${repo} ${tag} ${p.product} summary.en`).toBeGreaterThan(10);
               expect(isValidArabicReleaseText(p.summary.ar), `${repo} ${tag} ${p.product} summary.ar: ${p.summary.ar}`).toBe(true);
               expect(p.summary.ar, `${repo} ${tag} ${p.product} should not use standalone مباشر`).not.toMatch(/(?:^|\s)مباشر(?:\s|$)/);
               expect(p.highlights.length, `${repo} ${tag} ${p.product} highlight count`).toBeGreaterThanOrEqual(1);
               expect(p.highlights.length, `${repo} ${tag} ${p.product} highlight count`).toBeLessThanOrEqual(4);
               for (const h of p.highlights) {
                  expect((HIGHLIGHT_KINDS as readonly string[]).includes(h.kind), `${repo} ${tag} kind`).toBe(true);
                  expect(h.en.trim().length, `${repo} ${tag} highlight.en`).toBeGreaterThan(5);
                  expect(isValidArabicReleaseText(h.ar), `${repo} ${tag} highlight.ar: ${h.ar}`).toBe(true);
                  expect(h.ar, `${repo} ${tag} highlight should not use standalone مباشر`).not.toMatch(/(?:^|\s)مباشر(?:\s|$)/);
               }
            }
         }
      }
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
