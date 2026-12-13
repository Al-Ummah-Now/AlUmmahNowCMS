/**
 * PR release-note enforcement check for AlUmmahNowCMS (AUN-928).
 *
 * Fails a PR touching product code unless the PR body includes either:
 *   - `Release note: <plain English>` AND `Release note (ar): <Arabic without Latin/ASCII digits/«·»/«فيديو»>`
 *   - OR `Release note: none` (for internal-only changes)
 *
 * Dependabot PRs count as `none` automatically.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDependabotAuthor, isValidArabicSentence, parseReleaseNoteLines } from "./release-notes.ts";

const NON_PRODUCT_PREFIXES = [".github/", "docs/", "e2e/", "test/", "scripts/"];
const NON_PRODUCT_FILES = new Set([
   ".dev.vars.example",
   ".editorconfig",
   ".gitignore",
   ".nvmrc",
   ".prettierignore",
   ".prettierrc",
   ".prettierrc.json",
   "eslint.config.js",
   "eslint.config.mjs",
   "playwright.config.ts",
   "playwright.local.config.ts",
   "tsconfig.client.json",
   "tsconfig.json",
   "vitest.config.ts",
]);

/** True when a path belongs to shipped product code, schema/migrations, config, or runtime dependencies. */
export function isCmsProductPath(rawPath: string): boolean {
   const path = rawPath.replace(/^\/+/, "");
   if (!path) return false;
   if (NON_PRODUCT_PREFIXES.some((prefix) => path.startsWith(prefix))) return false;
   if (NON_PRODUCT_FILES.has(path)) return false;
   if (path.endsWith(".md") && !path.includes("/")) return false;
   return true;
}

export function touchesCmsProductCode(files: string[]): boolean {
   return files.some(isCmsProductPath);
}

const PLACEHOLDER_RE = /^<.*>$|^\[.*\]$|^(?:tbd|todo|n\/a|\.+|-+)$/i;

function hasPlainEnglish(text: string): boolean {
   const s = text.trim();
   if (s.length < 8) return false;
   if (PLACEHOLDER_RE.test(s)) return false;
   return /[A-Za-z]{2,}/.test(s);
}

export interface PrReleaseNoteCheckResult {
   ok: boolean;
   mode: "dependabot" | "non-product" | "none" | "note" | "invalid";
   errors: string[];
}

export function validatePrReleaseNote(input: {
   author?: string | null;
   body?: string | null;
   files: string[];
}): PrReleaseNoteCheckResult {
   if (isDependabotAuthor(input.author)) {
      return { ok: true, mode: "dependabot", errors: [] };
   }

   const touchesProduct = touchesCmsProductCode(input.files);
   const parsed = parseReleaseNoteLines(input.body ?? "");

   if (parsed.kind === "none") {
      return { ok: true, mode: "none", errors: [] };
   }

   if (!touchesProduct && parsed.kind === "missing" && !parsed.en && !parsed.ar) {
      return { ok: true, mode: "non-product", errors: [] };
   }

   const errors: string[] = [];
   if (parsed.kind === "missing") {
      if (!parsed.en) {
         errors.push('Missing `Release note: <plain English>` (or `Release note: none` for internal-only changes).');
      } else if (!hasPlainEnglish(parsed.en)) {
         errors.push("`Release note:` must be a plain English sentence (at least 8 characters, not a placeholder).");
      }
      if (!parsed.ar) {
         errors.push("Missing `Release note (ar): <plain Arabic>` (required alongside `Release note:`).");
      } else if (!isValidArabicSentence(parsed.ar) || parsed.ar.trim().length < 8) {
         errors.push("`Release note (ar):` must be plain Arabic with no Latin letters, ASCII digits, «·», or «فيديو» (use «مرئي/مرئيات»).");
      }
      return { ok: false, mode: "invalid", errors };
   }

   if (!hasPlainEnglish(parsed.en)) {
      errors.push("`Release note:` must be a plain English sentence (at least 8 characters, not a placeholder).");
   }
   if (!isValidArabicSentence(parsed.ar) || parsed.ar.trim().length < 8 || PLACEHOLDER_RE.test(parsed.ar.trim())) {
      errors.push("`Release note (ar):` must be plain Arabic with no Latin letters, ASCII digits, «·», or «فيديو» (use «مرئي/مرئيات»).");
   }

   if (errors.length > 0) {
      return { ok: false, mode: "invalid", errors };
   }
   return { ok: true, mode: "note", errors: [] };
}

async function fetchPrFiles(repo: string, prNumber: string, token: string): Promise<string[]> {
   const files: string[] = [];
   for (let page = 1; page <= 30; page++) {
      const url = `https://api.github.com/repos/${repo}/pulls/${prNumber}/files?per_page=100&page=${page}`;
      const res = await fetch(url, {
         headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "User-Agent": "AlUmmahNowCMS-release-note-check",
            "X-GitHub-Api-Version": "2022-11-28",
         },
      });
      if (!res.ok) {
         throw new Error(`Failed to list PR files (HTTP ${res.status})`);
      }
      const batch = (await res.json()) as { filename?: string }[];
      for (const f of batch) {
         if (f.filename) files.push(f.filename);
      }
      if (batch.length < 100) break;
   }
   return files;
}

async function main(): Promise<void> {
   const repo = process.env.GITHUB_REPOSITORY ?? "";
   const prNumber = process.env.PR_NUMBER ?? "";
   const token = process.env.GITHUB_TOKEN ?? "";
   const author = process.env.PR_AUTHOR ?? "";
   const body = process.env.PR_BODY ?? "";

   if (!repo || !prNumber || !token) {
      throw new Error("GITHUB_REPOSITORY, PR_NUMBER, and GITHUB_TOKEN env vars are required.");
   }

   const files = await fetchPrFiles(repo, prNumber, token);
   const result = validatePrReleaseNote({ author, body, files });

   if (result.ok) {
      process.stdout.write(`Release note check passed (${result.mode}, ${files.length} file(s)).\n`);
      return;
   }

   process.stderr.write("Release note check failed:\n");
   for (const err of result.errors) {
      process.stderr.write(`  - ${err}\n`);
   }
   process.stderr.write(
      "\nAdd both lines to the PR description:\n" +
         "  Release note: Plain English summary for staff or visitors.\n" +
         "  Release note (ar): ملخص واضح بالعربية دون حروف لاتينية أو أرقام إنجليزية.\n" +
         "Or for internal-only changes:\n" +
         "  Release note: none\n",
   );
   process.exitCode = 1;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(new URL(import.meta.url)));
if (isMain) {
   main().catch((err) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
   });
}
