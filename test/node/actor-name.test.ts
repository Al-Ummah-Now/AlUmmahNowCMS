/** Who made a change, by name (#170): what is stored and what is shown (src/lib/actor-name.ts). */
import { describe, expect, it } from "vitest";
import { actorLabel, actorNameColumns, cleanName, sessionNames } from "../../src/lib/actor-name.ts";

describe("actor names", () => {
   it("stores trimmed names, never an email", () => {
      expect(cleanName("  Yusuf   Rahman ")).toBe("Yusuf Rahman");
      expect(cleanName("")).toBeNull();
      expect(cleanName("   ")).toBeNull();
      expect(cleanName(undefined)).toBeNull();
      expect(cleanName("a@b.com")).toBeNull();
      expect(cleanName("Yusuf@Example.com ", "yusuf@example.com")).toBeNull();
   });

   it("reads the session's names", () => {
      expect(sessionNames({ email: "y@example.com", name_en: "Yusuf", name_ar: "يوسف" })).toEqual({ name: "Yusuf", nameAr: "يوسف" });
      expect(sessionNames({ email: "y@example.com", name_en: "y@example.com", name_ar: "" })).toEqual({ name: null, nameAr: null });
      expect(sessionNames(undefined)).toEqual({ name: null, nameAr: null });
      expect(actorNameColumns({ email: "y@example.com", name: "Yusuf", nameAr: null })).toEqual(["Yusuf", null]);
      expect(actorNameColumns(undefined)).toEqual([null, null]);
   });

   it("shows the name in the admin language, then the other one, then the email", () => {
      const row = { actor_email: "y@example.com", actor_name: "Yusuf", actor_name_ar: "يوسف" };
      expect(actorLabel(row, "en")).toBe("Yusuf");
      expect(actorLabel(row, "ar")).toBe("يوسف");
      expect(actorLabel({ ...row, actor_name_ar: null }, "ar")).toBe("Yusuf");
      expect(actorLabel({ ...row, actor_name: null }, "en")).toBe("يوسف");
      // Legacy rows (before migration 0029) have no name columns at all.
      expect(actorLabel({ actor_email: "y@example.com" }, "en")).toBe("y@example.com");
      expect(actorLabel({ actor_email: null }, "en")).toBeNull();
      expect(actorLabel({}, "ar")).toBeNull();
   });
});
