/** Migration 0029: actor_name / actor_name_ar on the three change logs (#170); expand-only, old rows untouched. */
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { destructiveStatements } from "../../scripts/migration-guard.ts";

const dir = new URL("../../migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = (name: string) => readFileSync(new URL(name, dir), "utf8");
const NAME = "0029_actor_names.sql";

describe("migration 0029_actor_names", () => {
   it("is expand-only", () => {
      expect(destructiveStatements(NAME, sql(NAME))).toEqual([]);
   });

   it("adds the name columns and keeps older rows (no name: shown by email)", () => {
      const db = new DatabaseSync(":memory:");
      for (const f of files.filter((x) => x < NAME)) db.exec(sql(f));
      db.exec("INSERT INTO timeline_changes (action, entry_kind, entry_ref, actor_email, created_at) VALUES ('add', 'post', 'p1', 'old@example.com', '2026-01-01')");
      db.exec(sql(NAME));
      for (const t of ["content_revisions", "timeline_changes", "trash_events"]) {
         const cols = (db.prepare(`PRAGMA table_info("${t}")`).all() as { name: string }[]).map((c) => c.name);
         expect(cols).toEqual(expect.arrayContaining(["actor_email", "actor_name", "actor_name_ar"]));
      }
      expect(db.prepare("SELECT actor_email, actor_name, actor_name_ar FROM timeline_changes").get()).toEqual({ actor_email: "old@example.com", actor_name: null, actor_name_ar: null });
   });
});
