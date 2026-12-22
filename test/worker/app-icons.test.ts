import { describe, expect, it } from "vitest";
import { faviconSvgPath, tabIconHtml, tabIconLinks } from "../../src/lib/app-icons.ts";
import { cookiesOf, makeWorker, signIn } from "./helpers.ts";

describe("tab and app icon links", () => {
   it("the staff shell links the icon for its environment", async () => {
      const { callback } = await signIn(["Moderator"], { id: "icons-ed", email: "icons-ed@example.com" });
      const cookie = cookiesOf(callback);
      const qa = await (await makeWorker()("/", { headers: { cookie } })).text();
      expect(qa).toContain('<link rel="icon" href="/favicon-qa.svg" type="image/svg+xml"/>');
      expect(qa).not.toContain("favicon-32x32.png");
      expect(qa).toContain('<link rel="manifest" href="/site.webmanifest"/>');
      const prod = await (await makeWorker(undefined, { ENVIRONMENT: "production" })("/", { headers: { cookie } })).text();
      expect(prod).toContain('<link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32"/>');
      expect(prod).toContain('<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"/>');
      expect(prod).not.toContain("image/svg+xml");
   });

   it("picks the variant per environment", () => {
      expect(faviconSvgPath("production")).toBeNull();
      expect(faviconSvgPath("stage")).toBe("/favicon-stage.svg");
      expect(faviconSvgPath("qa")).toBe("/favicon-qa.svg");
      expect(faviconSvgPath("local")).toBe("/favicon-qa.svg");
      expect(tabIconLinks("production").map((l) => l.sizes)).toEqual(["16x16 32x32 48x48", "16x16", "32x32", "48x48", "96x96"]);
      expect(tabIconLinks("stage").map((l) => l.href)).toEqual(["/favicon.ico", "/favicon-stage.svg"]);
      expect(tabIconHtml("production")).not.toContain("svg");
   });
});
