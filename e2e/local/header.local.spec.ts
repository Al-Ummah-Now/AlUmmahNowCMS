/**
 * The shared header (AlUmmahNow docs/design/NAV.md "Header"; owner 2026-11-14 "UNIFY") on the staff
 * shell and the signed-out pages, against the local `wrangler dev` CMS (playwright.local.config.ts):
 * order, 40px controls, the spec's breakpoints (1024 / 768 / 640 / 400), no links to other sites, language and
 * Light / Dark in the header (not the rail), the search under the bar below 1024px, and axe
 * (WCAG 2.2 AA) on the header in en/ar, light/dark, desktop and phone.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { envBadgeHtml } from "../../src/lib/fanous-nav/header.js";

// Browser globals used inside page.evaluate (the CMS typechecks e2e without the DOM lib)
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const document: any, getComputedStyle: any, window: any, location: any;

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 8798}`;
const ON = `http://localhost:${process.env.CMS_ON_PORT ?? 8595}`;
const RUN = `hd${Date.now().toString(36)}`;

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "viewports are set per test");

async function signIn(page: Page, suffix: string) {
   const as = { id: `e2e-admin-${suffix}`, email: `e2e-admin+${suffix}@example.test`, roles: ["Admin"], name: "Header Tester" };
   await fetch(`${MOCK}/__as`, { method: "POST", body: JSON.stringify(as) });
   await page.goto(`${ON}/sso/login?return=%2F`);
   await expect(page).toHaveURL(`${ON}/`);
}

async function axeHeader(page: Page, what: string) {
   const r = await new AxeBuilder({ page }).include("header.aun-header")
      // experimental in axe, off with the WCAG tags alone: the language button's name must hold its visible label (WCAG 2.5.3).
      // Before withTags(): options() replaces the whole options object, tags included.
      .options({ rules: { "label-content-name-mismatch": { enabled: true } } })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
   expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), what).toEqual([]);
}

/** The visible header slots, in reading order, with their boxes. */
const slots = (page: Page) =>
   page.evaluate(() => {
      const hd = document.querySelector("header.aun-header");
      const pick = (sel: string) => {
         const el = hd.querySelector(sel);
         if (!el) return null;
         const r = el.getBoundingClientRect();
         return getComputedStyle(el).display === "none" || r.width <= 1 ? null : { x: r.x, w: r.width, h: r.height };
      };
      return {
         bar: hd.getBoundingClientRect().height,
         menu: pick("[data-open-drawer]"),
         brand: pick(".aun-brand"),
         logo: pick(".aun-brand-mark"),
         brandText: pick(".aun-brand-text"),
         env: pick(".aun-env"),
         search: pick(".aun-search-slot"),
         searchBtn: pick(".aun-search-open"),
         create: pick(".btn.primary.sm"),
         /** Header links that leave the CMS (none: owner 2026-11-15, "No links to sites in header"). */
         offSite: [...hd.querySelectorAll("a[href]")].filter((a: any) => !a.closest(".aun-menu") && new URL(a.href).origin !== location.origin).map((a: any) => a.href),
         lang: pick(".aun-lang"),
         mode: pick(".mode-to-light") ?? pick(".mode-to-dark"),
         account: pick(".aun-acct-btn"),
         accountName: pick(".aun-acct-name"),
         scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
   });

test("staff shell: the shared header across the spec's breakpoints, en and ar", async ({ page }) => {
   await signIn(page, `${RUN}-bp`);
   await page.emulateMedia({ colorScheme: "dark" });
   for (const lang of ["en", "ar"] as const) {
      for (const width of [1440, 1100, 900, 700, 640, 390, 360]) {
         await page.setViewportSize({ width, height: 800 });
         await page.goto(`/pages?lang=${lang}`);
         const s = await slots(page);
         const at = `${lang} ${width}px`;
         expect(s.scrollX, `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
         expect(s.bar, `${at}: bar height`).toBeCloseTo(width < 640 ? 56 : 64, 0); // border-box: the 1px border is inside
         for (const k of ["lang", "mode", "account"] as const) {
            expect(s[k], `${at}: ${k} visible`).not.toBeNull();
            expect(s[k]!.h, `${at}: ${k} is 40px`).toBeCloseTo(40, 0);
         }
         expect(s.mode!.w, `${at}: sun/moon is 40×40`).toBeCloseTo(40, 0);
         expect(s.create!.h, `${at}: New is 40px`).toBeCloseTo(40, 0);
         expect(s.logo!.w, `${at}: logo`).toBe(width < 640 ? 32 : 36);
         expect(!!s.brandText, `${at}: wordmark`).toBe(width >= 600);
         expect(!!s.search, `${at}: search in the bar`).toBe(width >= 1024);
         expect(!!s.searchBtn, `${at}: search icon`).toBe(width < 1024);
         if (width < 1024) expect(s.create!.w, `${at}: New is a 40px icon`).toBeCloseTo(40, 0);
         expect(s.offSite, `${at}: no links to other sites`).toEqual([]);
         expect(!!s.accountName, `${at}: account name`).toBe(width >= 768);
         expect(!!s.menu, `${at}: drawer toggle`).toBe(width < 768);
         // reading order: language first, then sun/moon, then the account (mirrored in Arabic)
         const order = [s.lang, s.mode, s.account].filter(Boolean).map((b) => b!.x);
         const sorted = [...order].sort((a, b) => (lang === "ar" ? b - a : a - b));
         expect(order, `${at}: order`).toEqual(sorted);
      }
   }
   // the language button names the other language in its own script, keeps the screen and query
   await page.setViewportSize({ width: 1440, height: 800 });
   await page.goto("/pages?lang=en&q=zz");
   const langBtn = page.locator("header .aun-lang");
   await expect(langBtn).toHaveText("Switch to Arabic: العربية");
   await expect(langBtn.locator("span[lang=ar]")).toHaveText("العربية");
   await langBtn.click();
   await expect(page).toHaveURL(/\/pages\?lang=ar&q=zz$/);
   await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
   // and they are no longer in the rail
   await expect(page.locator("nav.rail .aun-lang, nav.rail [data-mode-toggle]")).toHaveCount(0);
   // the QA badge never shows outside QA / stage (this stack is ENVIRONMENT=local)
   await expect(page.locator("header .aun-env")).toHaveCount(0);
});

test("on phones the QA / STAGE badge stands on the logo and no two controls overlap, en and ar", async ({ page }) => {
   await signIn(page, `${RUN}-badge`);
   for (const lang of ["en", "ar"] as const) {
      await page.goto(`/pages?lang=${lang}`);
      for (const env of ["", "qa", "stage"]) {
         // this stack is ENVIRONMENT=local, which has no badge: the page's own builder draws it here
         await page.evaluate((html) => {
            document.querySelectorAll("header .aun-env").forEach((e: any) => e.remove());
            document.querySelector("header .aun-brand").insertAdjacentHTML("afterend", html);
         }, envBadgeHtml(env, lang));
         for (const width of [320, 360, 390, 430, 479, 480, 540, 599, 600, 640, 767]) {
            await page.setViewportSize({ width, height: 800 });
            const s = await slots(page);
            const at = `${lang} ${width}px ${env || "no badge"}`;
            expect(s.scrollX, `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
            const row = Object.entries({ menu: s.menu, logo: s.logo, brandText: s.brandText, searchBtn: s.searchBtn, create: s.create, lang: s.lang, mode: s.mode, account: s.account, env: s.env }).filter(([, b]) => b);
            expect(row.some(([k]) => k === "env"), `${at}: badge`).toBe(!!env);
            expect(!!s.searchBtn, `${at}: search icon`).toBe(width >= 360);
            for (const [i, [a, p]] of row.entries()) {
               for (const [b, q] of row.slice(i + 1)) {
                  const shared = Math.min(p!.x + p!.w, q!.x + q!.w) - Math.max(p!.x, q!.x);
                  if (a === "logo" && b === "env" && width < 480) expect(shared, `${at}: the badge is on the logo`).toBeGreaterThan(20);
                  else expect(shared, `${at}: ${a} and ${b} overlap`).toBeLessThanOrEqual(0.5);
               }
            }
         }
      }
   }
});

test("below 1024px the search opens as a sheet over the bar from its icon; Escape and the back arrow close it", async ({ page }) => {
   await signIn(page, `${RUN}-search`);
   for (const [width, lang] of [[900, "en"], [390, "ar"]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/?lang=${lang}`);
      const btn = page.getByTestId("header-search-open");
      const sheet = page.getByTestId("header-search-sheet");
      await expect(page.locator("#global-q")).toBeHidden();
      await btn.click();
      await expect(page.locator("#global-q")).toBeFocused();
      // the sheet covers the bar: same top and height, the full width
      const bar = (await page.locator("header.aun-header").boundingBox())!;
      const box = (await sheet.boundingBox())!;
      expect(Math.abs(box.y - bar.y), `${lang} ${width}px: sheet top`).toBeLessThanOrEqual(1);
      expect(Math.abs(box.height - bar.height), `${lang} ${width}px: sheet height`).toBeLessThanOrEqual(1);
      expect(box.width, `${lang} ${width}px: sheet width`).toBeCloseTo(width, 0);
      await axeHeader(page, `search open ${lang} ${width}`);
      await page.keyboard.press("Escape");
      await expect(page.locator("#global-q")).toBeHidden();
      await expect(btn).toBeFocused();
      await btn.click();
      await page.getByTestId("header-search-back").click();
      await expect(page.locator("#global-q")).toBeHidden();
   }
});

test("axe on the header: en/ar, light/dark, desktop and phone", async ({ page }) => {
   await signIn(page, `${RUN}-axe`);
   for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const lang of ["en", "ar"] as const) {
         for (const mode of ["dark", "light"] as const) {
            await page.goto(`/?lang=${lang}&mode=${mode}`);
            await axeHeader(page, `shell ${lang} ${mode} ${width}`);
            await page.goto(`/sso/logged-out?lang=${lang}&mode=${mode}`);
            await expect(page.locator("header .aun-signin")).toBeVisible();
            await axeHeader(page, `signed out ${lang} ${mode} ${width}`);
         }
      }
   }
});

test("the signed-out pages wear the same header: same heights and controls as the shell", async ({ page }) => {
   await page.setViewportSize({ width: 1440, height: 800 });
   for (const path of ["/sso/logged-out?lang=en", "/sso/passkey-needed?return=%2F&lang=en", "/no-such-page?lang=en"]) {
      await page.goto(path);
      const s = await slots(page);
      expect(s.bar, path).toBeCloseTo(64, 0);
      expect(s.logo!.w, path).toBe(36);
      expect(s.offSite, `${path}: no links to other sites`).toEqual([]);
      expect(s.lang!.h, path).toBeCloseTo(40, 0);
      expect(s.mode!.w, path).toBeCloseTo(40, 0);
      await expect(page.locator("header .aun-brand-app"), path).toHaveText("Content");
      await axeHeader(page, path);
   }
});

/** The bar's box, the brand's distance from its starting edge, every visible control's box, and the fonts in use. */
const line = (page: Page) =>
   page.evaluate(() => {
      const hd = document.querySelector("header.aun-header");
      const bar = hd.getBoundingClientRect();
      const rtl = getComputedStyle(hd).direction === "rtl";
      const brand = hd.querySelector(".aun-brand").getBoundingClientRect();
      const shown = [...hd.querySelectorAll("a, button, input, .aun-brand-mark")].filter((el: any) => {
         const r = el.getBoundingClientRect();
         return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden" && !el.closest(".aun-menu, .ac-list");
      });
      const fonts = new Set(
         [hd, ...hd.querySelectorAll(".aun-brand-name, .aun-brand-app, .aun-lang, .aun-acct-name, .aun-signin, .btn, #global-q")].map((el: any) => getComputedStyle(el).fontFamily),
      );
      return {
         height: bar.height,
         brandEdge: rtl ? window.innerWidth - brand.right : brand.left,
         rows: shown.map((el: any) => {
            const r = el.getBoundingClientRect();
            return { what: el.className || el.tagName, top: r.top - bar.top, bottom: bar.bottom - r.bottom };
         }),
         font: getComputedStyle(hd).fontFamily,
         fonts: [...fonts],
         scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
   });

/** Every 16px from 320 to 800, every 32px to 1440, and each breakpoint's last pixel. */
const WIDTHS = [...new Set([...Array.from({ length: 31 }, (_, i) => 320 + i * 16), ...Array.from({ length: 20 }, (_, i) => 832 + i * 32), 399, 639, 767, 1023, 1279])].sort((a, b) => a - b);

test("full width, one line from 320 to 1440px, in the contract's typeface (round 3)", async ({ page }) => {
   await signIn(page, `${RUN}-line`);
   await page.emulateMedia({ colorScheme: "dark" });
   for (const signedOut of [false, true]) {
      for (const lang of ["en", "ar"] as const) {
         for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto(signedOut ? `/sso/logged-out?lang=${lang}` : `/pages?lang=${lang}`);
            const l = await line(page);
            const at = `${signedOut ? "signed out" : "shell"} ${lang} ${width}px`;
            // exactly 64px (56px below 640px): one line, never a second row
            expect(l.height, `${at}: bar height`).toBe(width < 640 ? 56 : 64);
            for (const r of l.rows) {
               expect(r.top, `${at}: ${r.what} inside the bar`).toBeGreaterThanOrEqual(0);
               expect(r.bottom, `${at}: ${r.what} inside the bar`).toBeGreaterThanOrEqual(0);
            }
            expect(l.scrollX, `${at}: no sideways scroll`).toBeLessThanOrEqual(0);
            // full width: the brand starts at the edge (16px; 12px on phones, plus the drawer toggle below 768px)
            if (width >= 768 || signedOut) expect(l.brandEdge, `${at}: brand x`).toBeLessThanOrEqual(16);
            // one typeface: the contract's, on the bar and on every piece of text in it
            expect(l.font, `${at}: header font`).toMatch(lang === "ar" ? /^"Noto Naskh Arabic", "Geeza Pro", system-ui, "Segoe UI", Tahoma, sans-serif$/ : /^system-ui, -apple-system/);
            expect(l.fonts, `${at}: one font-family`).toEqual([l.font]);
         }
      }
   }
});

test("phones: the drawer toggle is the videos site's (40px .aun-icon-btn.aun-menu-btn, lucide menu, Menu / القائمة) and opens the drawer", async ({ page }) => {
   await signIn(page, `${RUN}-menu`);
   for (const lang of ["en", "ar"] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/pages?lang=${lang}`);
      const btn = page.locator("header.aun-header > button[data-open-drawer]");
      await expect(btn).toHaveAccessibleName(lang === "ar" ? "القائمة" : "Menu");
      await expect(btn).toHaveClass("aun-icon-btn aun-menu-btn only-phone");
      await expect(btn.locator("svg.lucide.lucide-menu line")).toHaveCount(3);
      const box = (await btn.boundingBox())!;
      expect(box.width).toBeCloseTo(40, 0);
      expect(box.height).toBeCloseTo(40, 0);
      // slot 1: before the brand, in reading order
      const brand = (await page.locator("header .aun-brand").boundingBox())!;
      expect(lang === "ar" ? box.x > brand.x : box.x < brand.x).toBe(true);
      await btn.click();
      await expect(page.locator("dialog#drawer")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog#drawer")).toBeHidden();
      // the rail is there from 768px: no toggle
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(btn).toBeHidden();
   }
});
