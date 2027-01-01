/**
 * Migration 0031: ads and sponsorships in the Privacy Policy and the Terms, and privacy facts corrected.
 * All or nothing per page and language, backed up first; a page an editor reworded is not touched.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { destructiveStatements } from "../../scripts/migration-guard.ts";

const dir = new URL("../../migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (name: string) => readFileSync(new URL(name, dir), "utf8");
const NAME = "0031_ads_policy_texts.sql";
const before = JSON.parse(readFileSync(new URL("../fixtures/legal-pages-before-0031.json", import.meta.url), "utf8")) as Record<string, string>;
const pages = Object.entries(before).map(([key, body]) => ({ key, body, slug: key.split(".")[0], locale: key.split(".")[1] }));
type Row = { body: string; blocks: string | null; updated_at: string };

function database(edit: (body: string, key: string) => string = (b) => b, blocks: (body: string) => string | null = (b) => JSON.stringify([{ id: "body", type: "markdown", text: b }])) {
   const db = new DatabaseSync(":memory:");
   for (const f of files.filter((x) => x < NAME)) db.exec(sql(f));
   for (const p of pages) {
      const body = edit(p.body, p.key);
      db.prepare("INSERT INTO pages (slug, locale, title, body, blocks, status, updated_at) VALUES (?, ?, ?, ?, ?, 'published', 'before')").run(p.slug, p.locale, p.key, body, blocks(body));
   }
   return db;
}
const row = (db: DatabaseSync, key: string) => db.prepare("SELECT body, blocks, updated_at FROM pages WHERE title = ?").get(key) as unknown as Row;
const backups = (db: DatabaseSync) => (db.prepare("SELECT title FROM pages_backup_0031 ORDER BY title").all() as { title: string }[]).map((r) => r.title);
const ALL = ["privacy.ar", "privacy.en", "terms.ar", "terms.en"];

describe("migration 0031_ads_policy_texts", () => {
   it("is allowed by the migration guard (one table, backed up)", () => {
      expect(destructiveStatements(NAME, sql(NAME))).toEqual([]);
   });

   it("changes the four pages, body and blocks alike, and backs each up", () => {
      const db = database();
      db.exec(sql(NAME));
      expect(backups(db)).toEqual(ALL);
      for (const { key, locale } of pages) {
         const { body, blocks, updated_at } = row(db, key);
         expect(body).toContain(locale === "en" ? "Last updated: January 1, 2027." : "آخر تحديث: ١ يناير ٢٠٢٧.");
         expect(body.split(locale === "en" ? "## Ads and sponsorships\n" : "## الإعلانات والرعايات\n")).toHaveLength(2);
         expect(JSON.parse(blocks!)[0].text).toBe(body);
         expect(updated_at).not.toBe("before");
      }
      expect(row(db, "privacy.en").body.split("revoke consent at any time.\n- **Visitor count:** on our main website")).toHaveLength(2);
      expect(row(db, "privacy.ar").body.split("في أي وقت.\n- **عدد الزيارات:** في موقعنا الرئيسي")).toHaveLength(2);
      expect(row(db, "privacy.en").body).not.toContain("do not collect personal data");
      expect(row(db, "privacy.ar").body).not.toContain("ولا تجمع بيانات شخصية");
   });

   it("keeps what an editor added elsewhere on the page", () => {
      const db = database((b) => `${b}\n\nAn editor's own line.`);
      db.exec(sql(NAME));
      expect(backups(db)).toEqual(ALL);
      expect(row(db, "terms.en").body).toMatch(/An editor's own line\.$/);
   });

   it("leaves a page alone when one known sentence was reworded, and the backup table shows it", () => {
      const db = database((b, key) => (key === "privacy.en" ? b.replace("- **DeepL:** optional", "- **DeepL:** the optional") : b));
      const old = row(db, "privacy.en");
      db.exec(sql(NAME));
      expect(row(db, "privacy.en")).toEqual(old);
      expect(backups(db)).toEqual(ALL.filter((k) => k !== "privacy.en"));
   });

   it("leaves a page alone when its blocks no longer have the sentence the body has", () => {
      const db = database(undefined, () => JSON.stringify([{ id: "body", type: "markdown", text: "Rewritten" }]));
      db.exec(sql(NAME));
      expect(backups(db)).toEqual([]);
      for (const { key, body } of pages) expect(row(db, key).body).toBe(body);
   });

   it("changes a page without blocks, and keeps it without", () => {
      const db = database(undefined, () => null);
      db.exec(sql(NAME));
      expect(backups(db)).toEqual(ALL);
      expect(row(db, "terms.ar").blocks).toBeNull();
   });

   it("does nothing where the CMS has no such pages, and nothing the second time", () => {
      const empty = new DatabaseSync(":memory:");
      for (const f of files.filter((x) => x <= NAME)) empty.exec(sql(f));
      expect(backups(empty)).toEqual([]);
      const db = database();
      db.exec(sql(NAME));
      const once = ALL.map((k) => row(db, k));
      db.exec(sql(NAME));
      expect(ALL.map((k) => row(db, k))).toEqual(once);
   });
});
