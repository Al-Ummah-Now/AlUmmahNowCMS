/**
 * The People screen with more people than one page holds: pages, search by email, no sideways scroll
 * and axe (WCAG 2.2 AA), in English and Arabic, desktop and phone. SHOTS=<folder> also keeps pictures.
 */
import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Browser globals used inside page.evaluate (the CMS typechecks e2e without the DOM lib)
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any;

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 8798}`;
const ON = `http://localhost:${process.env.CMS_ON_PORT ?? 8595}`;
const RUN = `pp${Date.now().toString(36)}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
   const rows = Array.from({ length: 60 }, (_, i) => `('aa-${RUN}-${String(i).padStart(2, "0")}@example.test','sso','${RUN}-${i}','editor')`).join(",");
   execFileSync("npx", ["wrangler", "d1", "execute", "DB", "--local", "-c", ".e2e-local/on/wrangler.json", "--persist-to", ".e2e-local/on/state", "--command", `INSERT INTO users (email, strategy, strategy_value, role) VALUES ${rows}`], { env: { ...process.env, CI: "true" } });
});

for (const lang of ["en", "ar"] as const) {
   test(`everyone is reachable by page and by search (${lang})`, async ({ page }, info) => {
      const email = `zz-${RUN}-${lang}-${info.project.name}@example.test`;
      await fetch(`${MOCK}/__as`, { method: "POST", body: JSON.stringify({ id: `${RUN}-${lang}-${info.project.name}`, email, roles: ["Admin"], name: "People Tester" }) });
      await page.goto(`${ON}/sso/login?return=%2F`);
      await expect(page).toHaveURL(`${ON}/`);
      const main = page.getByRole("main");
      const check = async (name: string) => {
         expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}: sideways scroll`).toBeLessThanOrEqual(0);
         expect(await main.locator(".li-title").evaluateAll((els) => els.filter((e: any) => e.scrollWidth > e.clientWidth).length), `${name}: emails cut`).toBe(0);
         const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
         expect(axe.violations.map((v) => v.id), name).toEqual([]);
         if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/people-${name}-${lang}-${info.project.name}.png`, fullPage: true });
      };
      await page.goto(`${ON}/people?lang=${lang}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(main.locator(".li")).toHaveCount(50);
      await expect(main.getByText(email)).toHaveCount(0);
      await check("first");
      // The other local specs sign people in too, so the last page is found by walking to it
      for (let n = 2; await main.locator('a[rel="next"]').count(); n++) {
         await main.locator('a[rel="next"]').click();
         await expect(page).toHaveURL(new RegExp(`[?&]page=${n}$`));
      }
      await expect(main.getByText(email)).toBeVisible();
      await check("last");
      await main.getByRole("searchbox").fill(email);
      await main.getByRole("search").getByRole("button").click();
      await expect(main.locator(".li")).toHaveCount(1);
      await expect(main.getByText(email)).toBeVisible();
      await check("search");
   });
}
