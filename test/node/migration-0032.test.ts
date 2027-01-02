/**
 * Migration 0032: how to report an ad, and no ads for our own other apps, in the Privacy Policy and the Terms, on the pages 0031 left. All or nothing per
 * page and language, backed up first; a page an editor reworded is not touched.
 */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { destructiveStatements } from "../../scripts/migration-guard.ts";

const dir = new URL("../../migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (name: string) => readFileSync(new URL(name, dir), "utf8");
const NAME = "0032_ad_report_policy_texts.sql";
const BEFORE = "0031_ads_policy_texts.sql";
const pages = Object.entries(JSON.parse(readFileSync(new URL("../fixtures/legal-pages-before-0031.json", import.meta.url), "utf8")) as Record<string, string>);
type Row = { body: string; blocks: string | null; updated_at: string };
const ALL = ["privacy.ar", "privacy.en", "terms.ar", "terms.en"];

/** The four pages as 0031 leaves them, then changed by `edit`. */
function database(edit?: (row: Row, key: string) => Partial<Row>, blocks = true) {
   const db = new DatabaseSync(":memory:");
   for (const f of files.filter((x) => x < BEFORE)) db.exec(sql(f));
   for (const [key, body] of pages) {
      const [slug, locale] = key.split(".");
      db.prepare("INSERT INTO pages (slug, locale, title, body, blocks, status, updated_at) VALUES (?, ?, ?, ?, ?, 'published', 'before')").run(slug!, locale!, key, body, blocks ? JSON.stringify([{ id: "body", type: "markdown", text: body }]) : null);
   }
   db.exec(sql(BEFORE));
   db.exec("UPDATE pages SET updated_at = 'before'");
   for (const key of ALL) {
      const next = { ...row(db, key), ...edit?.(row(db, key), key) };
      db.prepare("UPDATE pages SET body = ?, blocks = ? WHERE title = ?").run(next.body, next.blocks, key);
   }
   return db;
}
const row = (db: DatabaseSync, key: string) => db.prepare("SELECT body, blocks, updated_at FROM pages WHERE title = ?").get(key) as unknown as Row;
const backups = (db: DatabaseSync) => (db.prepare("SELECT title FROM pages_backup_0032 ORDER BY title").all() as { title: string }[]).map((r) => r.title);

describe("migration 0032_ad_report_policy_texts", () => {
   it("is allowed by the migration guard (one table, backed up)", () => {
      expect(destructiveStatements(NAME, sql(NAME))).toEqual([]);
   });

   it("changes the four pages, body and blocks alike, and backs each up", () => {
      const db = database();
      db.exec(sql(NAME));
      expect(backups(db)).toEqual(ALL);
      for (const key of ALL) {
         const { body, blocks, updated_at } = row(db, key);
         expect(body).toContain(key.endsWith("en") ? "Last updated: January 2, 2027." : "آخر تحديث: ٢ يناير ٢٠٢٧.");
         expect(body).toContain(key.endsWith("en") ? "from the menu on the ad itself" : "من قائمة الإعلان نفسه");
         expect(body).not.toMatch(/our own other apps|لتطبيقاتنا وخدماتنا الأخرى/);
         expect(JSON.parse(blocks!)[0].text).toBe(body);
         expect(updated_at).not.toBe("before");
      }
      // The section the privacy text names is on the page
      expect(row(db, "privacy.en").body).toContain("## Reporting content without an account");
      expect(row(db, "privacy.ar").body).toContain("## الإبلاغ عن محتوى دون حساب");
   });

   it("leaves a page alone when one known sentence was reworded, or only its blocks were", () => {
      const db = database((r, key) => (key === "terms.en" ? { body: r.body.replace("Anyone can report an ad", "You can report an ad") } : key === "privacy.ar" ? { blocks: '[{"id":"body","type":"markdown","text":"x"}]' } : {}));
      const old = [row(db, "terms.en"), row(db, "privacy.ar")];
      db.exec(sql(NAME));
      expect(backups(db)).toEqual(["privacy.en", "terms.ar"]);
      expect([row(db, "terms.en"), row(db, "privacy.ar")]).toEqual(old);
   });

   it("changes a page without blocks, keeps what an editor added, and does nothing the second time", () => {
      const db = database((r) => ({ body: `${r.body}\n\nAn editor's own line.` }), false);
      db.exec(sql(NAME));
      const once = ALL.map((k) => row(db, k));
      expect(backups(db)).toEqual(ALL);
      for (const r of once) expect([r.blocks, r.body.endsWith("An editor's own line.")]).toEqual([null, true]);
      db.exec(sql(NAME));
      expect(ALL.map((k) => row(db, k))).toEqual(once);
   });

   it("does nothing where the CMS has no such pages", () => {
      const db = new DatabaseSync(":memory:");
      for (const f of files.filter((x) => x <= NAME)) db.exec(sql(f));
      expect(backups(db)).toEqual([]);
   });
});
