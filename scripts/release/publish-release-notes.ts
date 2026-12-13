/**
 * Publishes or updates GitHub Release notes (`release-notes.json` + readable markdown body) for
 * AlUmmahNowCMS (AUN-RELEASE-NOTES §1).
 *
 *   node --experimental-strip-types scripts/release/publish-release-notes.ts publish --tag v2026.12.12 [--result release-result.json]
 *   node --experimental-strip-types scripts/release/publish-release-notes.ts rollback --reason "..." [--tag v2026.12.12] [--target-version <uuid>] [--run-url <url>]
 *
 * Uses `gh` with the workflow's `GITHUB_TOKEN` (no extra secrets).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
   buildCmsReleaseNotes,
   CMS_REPO,
   CMS_REPO_URL,
   markReleaseRolledBack,
   renderReleaseMarkdown,
   type MergedPull,
   type ReleaseDeployedItem,
   type ReleaseNotesDocument,
} from "./release-notes.ts";
import { previousTag as findPreviousTag } from "./release-tag.ts";

const OWNER_REPO = `Al-Ummah-Now/${CMS_REPO}`;
const RELEASE_TAG_RE = /^v\d{4}\.\d{2}\.\d{2}(?:\.\d+)?$/;

function argValue(argv: string[], flag: string): string | undefined {
   const idx = argv.indexOf(flag);
   return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : undefined;
}

function runCmd(cmd: string, args: string[], cwd: string): string {
   return execFileSync(cmd, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 32 * 1024 * 1024,
   }).trim();
}

function listReleaseTags(cwd: string): string[] {
   const out = runCmd("git", ["tag", "-l", "v*"], cwd);
   return out
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => RELEASE_TAG_RE.test(s));
}

interface GhPrSummary {
   number: number;
   title: string;
   body: string | null;
   merged_at: string | null;
   user?: { login?: string } | null;
   labels?: { name?: string }[];
}

function fetchMergedPulls(cwd: string, prev: string | null, tag: string): MergedPull[] {
   const range = prev ? `${prev}..${tag}` : tag;
   const shas = runCmd("git", ["log", "--format=%H", range], cwd)
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

   const seen = new Map<number, GhPrSummary>();
   for (const sha of shas) {
      let raw: string;
      try {
         raw = runCmd("gh", ["api", `repos/${OWNER_REPO}/commits/${sha}/pulls`], cwd);
      } catch {
         continue;
      }
      const list = JSON.parse(raw) as GhPrSummary[];
      for (const pr of list) {
         if (!pr.merged_at || seen.has(pr.number)) continue;
         seen.set(pr.number, pr);
      }
   }

   const pulls: MergedPull[] = [];
   const sorted = [...seen.values()].sort((a, b) => a.number - b.number);
   for (const pr of sorted) {
      let files: string[];
      try {
         const rawFiles = runCmd("gh", ["api", "--paginate", `repos/${OWNER_REPO}/pulls/${pr.number}/files`, "--jq", ".[].filename"], cwd);
         files = rawFiles
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean);
      } catch {
         files = [];
      }
      pulls.push({
         number: pr.number,
         title: pr.title,
         body: pr.body ?? "",
         files,
         labels: (pr.labels ?? []).map((l) => l.name ?? "").filter(Boolean),
         author: pr.user?.login ?? undefined,
      });
   }
   return pulls;
}

function listAddedMigrations(cwd: string, prev: string | null, tag: string): string[] {
   const args = prev ? ["diff", "--name-only", "--diff-filter=A", `${prev}..${tag}`, "--", "migrations/"] : ["ls-tree", "--name-only", "-r", tag, "migrations/"];
   try {
      return runCmd("git", args, cwd)
         .split("\n")
         .map((s) => s.trim())
         .filter((s) => s.endsWith(".sql"))
         .sort();
   } catch {
      return [];
   }
}

function readDeployed(resultPath: string | undefined): ReleaseDeployedItem[] {
   if (!resultPath || !existsSync(resultPath)) return [];
   try {
      const parsed = JSON.parse(readFileSync(resultPath, "utf8")) as { worker?: string; candidate?: string };
      if (parsed.worker && parsed.candidate) {
         return [{ worker: parsed.worker, version: parsed.candidate }];
      }
   } catch {
      /* ignore malformed result file */
   }
   return [];
}

function releaseExists(cwd: string, tag: string): boolean {
   try {
      runCmd("gh", ["release", "view", tag, "-R", OWNER_REPO], cwd);
      return true;
   } catch {
      return false;
   }
}

function publishRelease(cwd: string, tag: string, resultPath: string | undefined): void {
   if (!RELEASE_TAG_RE.test(tag)) throw new Error(`Invalid release tag: ${tag}`);
   const tags = listReleaseTags(cwd);
   const prev = findPreviousTag(tags, tag);
   const pulls = fetchMergedPulls(cwd, prev, tag);
   const migrations = listAddedMigrations(cwd, prev, tag);
   const deployed = readDeployed(resultPath);
   const publishedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

   const notes = buildCmsReleaseNotes({
      tag,
      previousTag: prev,
      publishedAt,
      pulls,
      migrations,
      deployed,
   });
   const markdown = renderReleaseMarkdown(notes);

   const dir = mkdtempSync(join(tmpdir(), "cms-release-notes-"));
   try {
      const jsonPath = join(dir, "release-notes.json");
      const bodyPath = join(dir, "release-body.md");
      writeFileSync(jsonPath, JSON.stringify(notes, null, 2) + "\n");
      writeFileSync(bodyPath, markdown);

      if (releaseExists(cwd, tag)) {
         runCmd("gh", ["release", "edit", tag, "-R", OWNER_REPO, "--title", tag, "--notes-file", bodyPath, "--prerelease=false"], cwd);
         runCmd("gh", ["release", "upload", tag, jsonPath, "-R", OWNER_REPO, "--clobber"], cwd);
      } else {
         runCmd("gh", ["release", "create", tag, jsonPath, "-R", OWNER_REPO, "--verify-tag", "--title", tag, "--notes-file", bodyPath], cwd);
      }
      process.stdout.write(`Published release notes for ${CMS_REPO} ${tag} (${notes.products.map((p) => p.product).join(", ")})\n`);
   } finally {
      rmSync(dir, { recursive: true, force: true });
   }
}

function latestProductionReleaseTag(cwd: string): string | null {
   try {
      const raw = runCmd("gh", ["release", "list", "-R", OWNER_REPO, "--exclude-drafts", "--exclude-pre-releases", "--limit", "20", "--json", "tagName"], cwd);
      const list = JSON.parse(raw) as { tagName: string }[];
      return list.find((r) => RELEASE_TAG_RE.test(r.tagName))?.tagName ?? null;
   } catch {
      return null;
   }
}

function rollbackRelease(cwd: string, opts: { tag?: string; reason: string; actor?: string; targetVersion?: string; runUrl?: string }): void {
   const tag = opts.tag && RELEASE_TAG_RE.test(opts.tag) ? opts.tag : latestProductionReleaseTag(cwd);
   if (!tag) {
      process.stdout.write(`No production GitHub release found for ${CMS_REPO}; skipping release-notes rollback marker.\n`);
      return;
   }

   const dir = mkdtempSync(join(tmpdir(), "cms-release-rollback-"));
   try {
      const jsonPath = join(dir, "release-notes.json");
      let notes: ReleaseNotesDocument;
      try {
         runCmd("gh", ["release", "download", tag, "-R", OWNER_REPO, "-p", "release-notes.json", "-D", dir, "--clobber"], cwd);
         notes = JSON.parse(readFileSync(jsonPath, "utf8")) as ReleaseNotesDocument;
      } catch {
         notes = {
            schema: 1,
            repo: CMS_REPO,
            tag,
            publishedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
            previousTag: null,
            compareUrl: `${CMS_REPO_URL}/tree/${tag}`,
            products: [
               {
                  product: "cms",
                  summary: { en: "This release was rolled back.", ar: "تم التراجع عن هذا الإصدار." },
                  highlights: [],
                  technical: [],
                  migrations: [],
                  deployed: [],
               },
            ],
         };
      }

      const updated = markReleaseRolledBack(notes, {
         at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
         reason: opts.reason,
         actor: opts.actor,
         targetVersion: opts.targetVersion,
         runUrl: opts.runUrl,
      });
      const markdown = renderReleaseMarkdown(updated);
      const bodyPath = join(dir, "release-body.md");
      writeFileSync(jsonPath, JSON.stringify(updated, null, 2) + "\n");
      writeFileSync(bodyPath, markdown);

      runCmd("gh", ["release", "edit", tag, "-R", OWNER_REPO, "--notes-file", bodyPath], cwd);
      runCmd("gh", ["release", "upload", tag, jsonPath, "-R", OWNER_REPO, "--clobber"], cwd);
      process.stdout.write(`Marked ${CMS_REPO} ${tag} as rolled back.\n`);
   } finally {
      rmSync(dir, { recursive: true, force: true });
   }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(new URL(import.meta.url)));
if (isMain) {
   const argv = process.argv.slice(2);
   const cmd = argv[0];
   const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
   if (cmd === "publish") {
      const tag = argValue(argv, "--tag");
      if (!tag) throw new Error("--tag is required");
      publishRelease(root, tag, argValue(argv, "--result"));
   } else if (cmd === "rollback") {
      rollbackRelease(root, {
         tag: argValue(argv, "--tag"),
         reason: argValue(argv, "--reason") ?? "manual rollback",
         actor: argValue(argv, "--actor") ?? process.env.GITHUB_ACTOR,
         targetVersion: argValue(argv, "--target-version"),
         runUrl: argValue(argv, "--run-url"),
      });
   } else {
      throw new Error("Usage: publish-release-notes.ts publish|rollback ...");
   }
}
