/**
 * Release notes generator for AlUmmahNowCMS (AUN-RELEASE-NOTES §1).
 *
 * Builds schema-v1 `release-notes.json` and readable GitHub Release markdown from merged PRs
 * between `previousTag` and `tag`, split into products `"cms"` and `"www"` by touched paths.
 *
 * No paid AI call: drafts plain English and Arabic summaries/highlights deterministically from PR
 * titles and `Release note:` lines, redacts security fixes to plain wording, and enforces the
 * Arabic rules («مرئي», no Latin letters or ASCII digits inside Arabic sentences, no «·»).
 */

export type ReleaseProduct = "www" | "cms";
export type HighlightKind = "new" | "improved" | "fixed" | "security";
export type ReleaseStatus = "live" | "rolled-back" | "superseded";

export interface LocalizedText {
   en: string;
   ar: string;
}

export interface ReleaseHighlight {
   en: string;
   ar: string;
   kind: HighlightKind;
}

export interface ReleaseTechnicalItem {
   pr: number;
   title: string;
   url: string;
   area: string;
}

export interface ReleaseDeployedItem {
   worker: string;
   version: string;
   app?: string;
}

export interface ReleaseProductNotes {
   product: ReleaseProduct;
   summary: LocalizedText;
   highlights: ReleaseHighlight[];
   technical: ReleaseTechnicalItem[];
   migrations: string[];
   deployed: ReleaseDeployedItem[];
}

export interface ReleaseRollbackInfo {
   at: string;
   reason?: string;
   actor?: string;
   targetVersion?: string;
   runUrl?: string;
}

export interface ReleaseNotesDocument {
   schema: 1;
   repo: string;
   tag: string;
   publishedAt: string;
   previousTag: string | null;
   compareUrl: string;
   status?: ReleaseStatus;
   rollbackUrl?: string;
   rollback?: ReleaseRollbackInfo;
   products: ReleaseProductNotes[];
}

export interface MergedPull {
   number: number;
   title: string;
   body: string;
   files: string[];
   labels?: string[];
   security?: boolean;
   author?: string;
}

export const CMS_REPO = "AlUmmahNowCMS";
export const CMS_REPO_URL = `https://github.com/Al-Ummah-Now/${CMS_REPO}`;

const DEPENDABOT_RE = /^(?:app\/)?dependabot(?:\[bot\])?$/i;

export function isDependabotAuthor(author: string | undefined | null): boolean {
   return Boolean(author && DEPENDABOT_RE.test(author.trim()));
}

/** Strip HTML comments (such as PR template guidance) before parsing Release note lines. */
export function stripHtmlComments(raw: string): string {
   let s = raw;
   for (;;) {
      const start = s.indexOf("<!--");
      if (start < 0) break;
      const end = s.indexOf("-->", start + 4);
      if (end < 0) {
         s = s.slice(0, start);
         break;
      }
      s = s.slice(0, start) + s.slice(end + 3);
   }
   return s;
}

export type ParsedPrReleaseNote =
   | { kind: "none" }
   | { kind: "note"; en: string; ar: string }
   | { kind: "missing"; en?: string; ar?: string };

/** Parse `Release note:` / `Release note (ar):` / `Release note: none` lines from a PR body. */
export function parseReleaseNoteLines(rawBody: string): ParsedPrReleaseNote {
   const body = stripHtmlComments(rawBody || "");
   const enRaw =
      body.match(/^[ \t]*Release note\s*\(en\):\s*(.+)$/im)?.[1]?.trim() ??
      body.match(/^[ \t]*Release note:\s*(.+)$/im)?.[1]?.trim() ??
      "";
   if (/^none$/i.test(enRaw)) {
      return { kind: "none" };
   }
   const arRaw = body.match(/^[ \t]*Release note\s*\(ar\):\s*(.+)$/im)?.[1]?.trim() ?? "";
   if (enRaw && arRaw) {
      return { kind: "note", en: enRaw, ar: arRaw };
   }
   return { kind: "missing", ...(enRaw ? { en: enRaw } : {}), ...(arRaw ? { ar: arRaw } : {}) };
}

const EASTERN_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Convert ASCII digits 0–9 to Eastern Arabic (Hindi) numerals ٠–٩ (standalone for CI scripts). */
export function toArabicDigits(n: number): string {
   return String(Math.trunc(n)).replace(/\d/g, (d) => EASTERN_DIGITS[Number(d)] ?? d);
}

/** Arabic plural for "change" (تغيير): 1, 2, 3–10, 11–99, 100+. */
export function arabicChangeCount(n: number): string {
   const mod100 = n % 100;
   if (n === 1) return "تغيير واحد";
   if (n === 2) return "تغييران";
   if (mod100 >= 3 && mod100 <= 10) return `${toArabicDigits(n)} تغييرات`;
   if (mod100 >= 11 && mod100 <= 99) return `${toArabicDigits(n)} تغييرًا`;
   return `${toArabicDigits(n)} تغيير`;
}

/** Arabic plural for "update/fix/improvement" categories in summary sentences. */
export function arabicSummaryCount(n: number, product: ReleaseProduct): string {
   const productAr = product === "www" ? "الموقع العام" : "نظام إدارة المحتوى";
   if (n === 0) return `تحديث صيانة لـ${productAr}.`;
   if (n === 1) return `يتضمن هذا الإصدار تحديثًا واحدًا في ${productAr}.`;
   if (n === 2) return `يتضمن هذا الإصدار تحديثين في ${productAr}.`;
   return `يتضمن هذا الإصدار ${arabicChangeCount(n)} في ${productAr}.`;
}

export function englishSummaryCount(n: number, product: ReleaseProduct): string {
   const productEn = product === "www" ? "the public site" : "the CMS";
   if (n === 0) return `Maintenance update for ${productEn}.`;
   if (n === 1) return `This release includes 1 update for ${productEn}.`;
   return `This release includes ${n} updates for ${productEn}.`;
}

/** Map one repository file path to the product(s) and area(s) it affects in AlUmmahNowCMS. */
export function classifyCmsPath(rawPath: string): { product: ReleaseProduct; area: string }[] {
   const path = rawPath.replace(/^\/+/, "");

   // Purely www-facing public APIs & public render resolvers
   if (
      path === "src/routes/public-api.ts" ||
      path === "src/routes/public-scholars.ts" ||
      path === "src/routes/preview.ts" ||
      path === "src/lib/preview.ts" ||
      path === "src/lib/blocks-public.ts" ||
      path === "src/lib/indexnow.ts" ||
      path === "src/lib/scholars/ref-public.ts" ||
      path === "src/lib/scholars/main-site.ts" ||
      path === "docs/PUBLIC_API.md"
   ) {
      return [{ product: "www", area: "public-api" }];
   }

   // Home timeline feed, image variants, search & snapshots power www and are managed in CMS
   if (path.startsWith("src/lib/feed/") || path === "docs/FEED.md") {
      return [
         { product: "www", area: "feed" },
         { product: "cms", area: "feed" },
      ];
   }
   if (path.startsWith("src/lib/variants/")) {
      return [
         { product: "www", area: "media-variants" },
         { product: "cms", area: "media-variants" },
      ];
   }
   if (path.startsWith("src/lib/search/")) {
      return [
         { product: "www", area: "search" },
         { product: "cms", area: "search" },
      ];
   }
   if (path === "src/lib/snapshots.ts" || path === "src/lib/video-snapshots.ts") {
      return [
         { product: "www", area: "snapshots" },
         { product: "cms", area: "snapshots" },
      ];
   }

   // Core shared schema, migrations, content rules, blocks, runtime entry
   if (
      path.startsWith("migrations/") ||
      path === "src/schema.ts" ||
      path === "src/lib/blocks.ts" ||
      path === "src/lib/content-rules.ts" ||
      path === "src/lib/schedule.ts" ||
      path === "src/lib/slug.ts" ||
      path === "src/lib/slug-suggest.ts" ||
      path === "src/lib/format.ts" ||
      path === "src/index.ts" ||
      path === "src/app.ts" ||
      path === "src/env.ts" ||
      path === "wrangler.jsonc" ||
      path === "package.json" ||
      path === "package-lock.json"
   ) {
      const area = path.startsWith("migrations/") ? "migrations" : path.startsWith("src/lib/") ? "shared" : "core";
      return [
         { product: "cms", area },
         { product: "www", area },
      ];
   }

   // CMS admin screens, AI assist, Qaf, SSO, picker, release notes, scripts, CI, docs
   if (path.startsWith("src/admin/")) return [{ product: "cms", area: "admin" }];
   if (path.startsWith("src/lib/ai/")) return [{ product: "cms", area: "ai-assist" }];
   if (path.startsWith("src/lib/qaf/")) return [{ product: "cms", area: "qaf" }];
   if (path.startsWith("src/lib/release-notes/")) return [{ product: "cms", area: "release-notes" }];
   if (path.startsWith("src/lib/translation-flags/")) return [{ product: "cms", area: "translation" }];
   if (path.startsWith("src/lib/scholars/")) return [{ product: "cms", area: "scholars" }];
   if (path.startsWith("src/routes/sso.ts") || path === "src/lib/oidc.ts" || path === "src/lib/passkeys.ts") {
      return [{ product: "cms", area: "sso" }];
   }
   if (path.startsWith("src/routes/picker.ts")) return [{ product: "cms", area: "picker" }];
   if (path.startsWith("scripts/") || path.startsWith(".github/")) return [{ product: "cms", area: "release" }];
   if (path.startsWith("e2e/") || path.startsWith("test/")) return [{ product: "cms", area: "tests" }];
   if (path.startsWith("docs/") || path.endsWith(".md")) return [{ product: "cms", area: "docs" }];
   return [{ product: "cms", area: "cms" }];
}

const SECURITY_TITLE_RE = /^(?:sec|security)(?:\([^)]*\))?!?:/i;
const SECURITY_LABEL_RE = /\bsecurity\b/i;

export function isSecurityPull(pull: MergedPull): boolean {
   if (pull.security) return true;
   if (SECURITY_TITLE_RE.test(pull.title.trim())) return true;
   if (pull.labels?.some((l) => SECURITY_LABEL_RE.test(l))) return true;
   return false;
}

const FALLBACK_COPY: Record<HighlightKind, LocalizedText> = {
   new: { en: "New features are available.", ar: "تتوفر مزايا جديدة." },
   improved: { en: "This update includes improvements.", ar: "يتضمن هذا التحديث تحسينات." },
   fixed: { en: "This update fixes issues.", ar: "يعالج هذا التحديث بعض المشكلات." },
   security: { en: "Security fix", ar: "إصلاح أمني" },
};

/** Clean user-facing English line: strips conventional-commit prefix and PR numbers. */
export function cleanEnglishNote(raw: string): string {
   let s = raw
      .replace(/^\w+(?:\([^)]*\))?!?:\s*/, "")
      .replace(/\s*\(#\d+\)/g, "")
      .replace(/\b[A-Za-z]+#\d+\b/g, "")
      .replace(/#\d+/g, "")
      .replace(/\s+/g, " ")
      .trim();
   if (!s) return "";
   s = s.charAt(0).toUpperCase() + s.slice(1);
   if (!/[.!?]$/.test(s)) s += ".";
   return s;
}

/** Checks that an Arabic release-note sentence follows the platform's Arabic rules. */
export function isValidArabicSentence(text: string): boolean {
   const s = text.trim();
   if (!s) return false;
   // Must contain Arabic script, and no Latin letters, ASCII digits, middle dot, or «فيديو»
   if (!/[\u0600-\u06FF]/.test(s)) return false;
   if (/[A-Za-z0-9·]/.test(s)) return false;
   if (/فيديو/.test(s)) return false;
   return true;
}

interface CandidateHighlight {
   highlight: ReleaseHighlight;
   curated: boolean;
}

const KIND_PRIORITY: Record<HighlightKind, number> = {
   new: 0,
   improved: 1,
   fixed: 2,
   security: 3,
};

export function highlightFromPull(pull: MergedPull): ReleaseHighlight | null {
   return candidateHighlightFromPull(pull)?.highlight ?? null;
}

function candidateHighlightFromPull(pull: MergedPull): CandidateHighlight | null {
   if (isSecurityPull(pull)) {
      return { highlight: { en: FALLBACK_COPY.security.en, ar: FALLBACK_COPY.security.ar, kind: "security" }, curated: true };
   }
   if (isDependabotAuthor(pull.author)) {
      return null;
   }
   const parsed = parseReleaseNoteLines(pull.body);
   if (parsed.kind === "none") {
      return null;
   }

   const kind: HighlightKind = /^feat(?:\([^)]*\))?!?:/i.test(pull.title.trim())
      ? "new"
      : /^fix(?:\([^)]*\))?!?:/i.test(pull.title.trim())
        ? "fixed"
        : "improved";

   if (parsed.kind === "note") {
      const en = cleanEnglishNote(parsed.en);
      if (en && isValidArabicSentence(parsed.ar)) {
         return { highlight: { en, ar: parsed.ar.trim(), kind }, curated: true };
      }
   }

   const enFallback = cleanEnglishNote(parsed.kind === "missing" && parsed.en ? parsed.en : pull.title) || FALLBACK_COPY[kind].en;
   const arFallback = parsed.kind === "missing" && parsed.ar && isValidArabicSentence(parsed.ar) ? parsed.ar.trim() : FALLBACK_COPY[kind].ar;
   return { highlight: { en: enFallback, ar: arFallback, kind }, curated: false };
}

export function dedupeHighlights(items: ReleaseHighlight[]): ReleaseHighlight[] {
   const seen = new Set<string>();
   const out: ReleaseHighlight[] = [];
   for (const item of items) {
      const key = `${item.kind}:${item.en.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
   }
   return out;
}

function selectHighlights(candidates: CandidateHighlight[]): ReleaseHighlight[] {
   const curated = candidates.filter((c) => c.curated).map((c) => c.highlight);
   // Never mix generic fallback sentences when curated user-facing notes exist
   const chosen = curated.length > 0 ? curated : candidates.map((c) => c.highlight);
   const sorted = [...chosen].sort((a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]);
   return dedupeHighlights(sorted);
}

function summarize(highlights: ReleaseHighlight[], product: ReleaseProduct): LocalizedText {
   if (highlights.length === 0) {
      return {
         en: englishSummaryCount(0, product),
         ar: arabicSummaryCount(0, product),
      };
   }
   if (highlights.length === 1) {
      return { en: highlights[0].en, ar: highlights[0].ar };
   }
   // Prefer user-facing feat ("new") notes first, then other non-security notes
   const lead = highlights.find((h) => h.kind === "new") ?? highlights.find((h) => h.kind !== "security") ?? highlights[0];
   const second = highlights.find((h) => h !== lead && h.kind !== "security");
   if (second && highlights.length === 2) {
      return {
         en: `${lead.en} ${second.en}`,
         ar: `${lead.ar} ${second.ar}`,
      };
   }
   return {
      en: `${lead.en} ${englishSummaryCount(highlights.length, product)}`,
      ar: `${lead.ar} ${arabicSummaryCount(highlights.length, product)}`,
   };
}

export function buildCmsReleaseNotes(input: {
   tag: string;
   previousTag: string | null;
   publishedAt: string;
   pulls: MergedPull[];
   migrations: string[];
   deployed: ReleaseDeployedItem[];
}): ReleaseNotesDocument {
   const byProduct = new Map<
      ReleaseProduct,
      { candidates: CandidateHighlight[]; technical: ReleaseTechnicalItem[]; migrations: string[] }
   >([
      ["cms", { candidates: [], technical: [], migrations: [] }],
      ["www", { candidates: [], technical: [], migrations: [] }],
   ]);

   for (const pull of input.pulls) {
      const security = isSecurityPull(pull);
      const files = pull.files.length ? pull.files : ["src/admin/"];
      const matches = files.flatMap(classifyCmsPath);
      const candidate = candidateHighlightFromPull(pull);
      for (const product of ["cms", "www"] as const) {
         const areas = [...new Set(matches.filter((m) => m.product === product).map((m) => m.area))];
         if (!areas.length) continue;
         const bucket = byProduct.get(product)!;
         bucket.technical.push({
            pr: pull.number,
            title: security ? FALLBACK_COPY.security.en : pull.title.trim(),
            url: `${CMS_REPO_URL}/pull/${pull.number}`,
            area: areas.join(", "),
         });
         if (candidate) bucket.candidates.push(candidate);
      }
   }

   for (const mig of input.migrations) {
      const matches = classifyCmsPath(mig);
      for (const product of ["cms", "www"] as const) {
         if (matches.some((m) => m.product === product)) {
            byProduct.get(product)!.migrations.push(mig);
         }
      }
   }

   const products: ReleaseProductNotes[] = [];
   for (const product of ["cms", "www"] as const) {
      const bucket = byProduct.get(product)!;
      // Always include "cms" for a CMS release; include "www" when www-facing changes or migrations occurred
      if (product === "www" && bucket.technical.length === 0 && bucket.migrations.length === 0) {
         continue;
      }
      const highlights = selectHighlights(bucket.candidates);
      products.push({
         product,
         summary: summarize(highlights, product),
         highlights,
         technical: bucket.technical,
         migrations: [...new Set(bucket.migrations)],
         deployed: input.deployed,
      });
   }

   return {
      schema: 1,
      repo: CMS_REPO,
      tag: input.tag,
      publishedAt: input.publishedAt,
      previousTag: input.previousTag,
      compareUrl: input.previousTag ? `${CMS_REPO_URL}/compare/${input.previousTag}...${input.tag}` : `${CMS_REPO_URL}/tree/${input.tag}`,
      status: "live",
      products,
   };
}

export function markReleaseRolledBack(notes: ReleaseNotesDocument, info: ReleaseRollbackInfo): ReleaseNotesDocument {
   return {
      ...notes,
      status: "rolled-back",
      rollbackUrl: info.runUrl ?? notes.rollbackUrl,
      rollback: { ...info },
   };
}

const escapeMd = (value: string): string =>
   value
      .replace(/[\r\n]+/g, " ")
      .replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch] ?? ch)
      .replace(/[\\[\]()`*_@]/g, "\\$&");

const PRODUCT_HEADING: Record<ReleaseProduct, string> = {
   cms: "CMS",
   www: "Site (www)",
};

export function renderReleaseMarkdown(notes: ReleaseNotesDocument): string {
   const statusLabel = notes.status === "rolled-back" ? "**Rolled back**" : notes.status === "superseded" ? "**Superseded**" : "**Live**";
   const lines: string[] = [statusLabel];
   if (notes.status === "rolled-back" && notes.rollback?.reason) {
      lines.push(`Rollback reason: ${escapeMd(notes.rollback.reason)}`);
   }
   if (notes.rollbackUrl) {
      lines.push(`[Rollback run](${notes.rollbackUrl})`);
   }
   lines.push(`[Compare changes](${notes.compareUrl})`);

   for (const product of notes.products) {
      lines.push("", `## ${PRODUCT_HEADING[product.product]}`, "", escapeMd(product.summary.en), "", escapeMd(product.summary.ar));
      if (product.highlights.length) {
         lines.push("");
         for (const item of product.highlights) {
            lines.push(`- [${item.kind}] ${escapeMd(item.en)} / ${escapeMd(item.ar)}`);
         }
      }
      lines.push("", "### Technical details", "");
      if (product.technical.length) {
         for (const item of product.technical) {
            lines.push(`- [#${item.pr}](${item.url}) ${escapeMd(item.title)} (${escapeMd(item.area)})`);
         }
      } else {
         lines.push("- No pull requests listed in this range.");
      }
      for (const migration of product.migrations) {
         lines.push(`- Migration: \`${migration.replace(/`/g, "")}\``);
      }
      for (const dep of product.deployed) {
         lines.push(`- Deployed ${escapeMd(dep.worker)}: \`${dep.version.replace(/`/g, "")}\``);
      }
   }
   return lines.join("\n") + "\n";
}
