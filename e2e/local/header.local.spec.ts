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

/**
 * Larger text on a phone (AlUmmahNow docs/design/NAV.md "Larger text"): the bar keeps its size and holds fewer things;
 * each control is in the bar or in the menu, never in both. Chrome takes the reader's text size as its own setting.
 * Pictures: e2e-artifacts/header-text/.
 */
for (const text of [100, 130, 150, 200]) {
   test(`the header with text at ${text}%: nothing touches or leaves the screen, what leaves the bar is in the menu`, async ({ page, playwright }) => {
      test.setTimeout(180_000);
      await signIn(page, `${RUN}-text${text}`);
      const cookies = await page.context().cookies();
      const browser = await playwright.chromium.launch({ args: text === 100 ? [] : [`--blink-settings=defaultFontSize=${Math.round((16 * text) / 100)}`] });
      try {
         const problems = new Set<string>();
         for (const signedOut of [false, true]) {
            const context = await browser.newContext({ baseURL: ON, viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, colorScheme: "dark", reducedMotion: "reduce" });
            if (!signedOut) await context.addCookies(cookies);
            const p = await context.newPage();
            for (const lang of ["en", "ar"] as const) {
               await p.goto(signedOut ? `/sso/logged-out?lang=${lang}` : `/pages?lang=${lang}`);
               const at = `${signedOut ? "signed-out" : "shell"}-${lang}`;
               const measure = () =>
                  p.evaluate(async () => {
                     await document.fonts.ready;
                     await new Promise((done) => window.requestAnimationFrame(() => window.requestAnimationFrame(done)));
                     const hd = document.querySelector("header.aun-header");
                     const shown = (el: any) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
                     const controls: Record<string, string> = { menu: ".aun-menu-btn", logo: ".aun-brand", search: ".aun-search-open", create: ".aun-header-tools .btn", lang: ".aun-lang", mode: ".aun-mode", account: ".aun-acct-btn", signIn: ".aun-signin" };
                     const bar = Object.entries(controls).flatMap(([name, sel]) => {
                        const el: any = [...hd.querySelectorAll(sel)].find(shown);
                        if (!el) return [];
                        const r = el.getBoundingClientRect();
                        return [{ name, left: r.left, right: r.right, height: r.height }];
                     });
                     // the drawer and the panel are closed: a row is in the menu when no rule takes it away
                     const rows: Record<string, string> = { search: ".aun-more-search", mode: ".aun-more-mode", lang: ".aun-more-lang", create: ".more-new" };
                     const menu = Object.keys(rows).filter((name) => [...document.querySelectorAll(rows[name])].some((el: any) => getComputedStyle(el).display !== "none"));
                     return {
                        bar: bar.sort((a: any, b: any) => a.left - b.left), menu, width: document.documentElement.clientWidth, over: hd.scrollWidth - hd.clientWidth,
                        height: hd.getBoundingClientRect().height, mark: hd.querySelector(".aun-brand-mark").getBoundingClientRect().width, rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
                     };
                  });
               for (const width of [320, 344, 360, 390, 400, 430, 600]) {
                  await p.setViewportSize({ width, height: 740 });
                  const s = await measure();
                  const say = (what: string) => problems.add(`${at} ${width}px: ${what}`);
                  const inBar = s.bar.map((b: any) => b.name);
                  expect(s.rem, "the text size is the one under test").toBe(Math.round((16 * text) / 100));
                  if (s.over > 0) say(`the bar is ${s.over}px too wide`);
                  if (Math.abs(s.mark - 2 * s.rem) > 0.5) say(`the logo is ${s.mark}px`);
                  if (Math.abs(s.height - 3.5 * s.rem) > 0.5) say(`the bar is ${s.height}px high`);
                  for (const need of ["logo", signedOut ? "signIn" : "account"]) if (!inBar.includes(need)) say(`no ${need}`);
                  for (const name of signedOut ? ["mode", "lang"] : ["mode", "lang", "create", "search"]) {
                     const places = Number(inBar.includes(name)) + Number(s.menu.includes(name));
                     // from 20rem to 22.49rem there is no search in the bar: Pages and Posts have their own
                     if (places !== 1 && !(name === "search" && places === 0 && s.width >= 20 * s.rem && s.width < 22.5 * s.rem)) say(`${name} is in ${places} places`);
                  }
                  if (text === 100 && s.menu.length) say(`left the bar at the normal size: ${s.menu.join(", ")}`);
                  if (inBar.includes("menu") !== (!signedOut || s.menu.length > 0)) say(`menu button in the bar: ${inBar.includes("menu")}`);
                  // at the normal size the contract sets the logo's link against the menu button; its own 4px padding is the space seen
                  const menuGap = s.width >= 20 * s.rem ? -0.5 : 3;
                  s.bar.forEach((b: any, i: number) => {
                     if (b.left < -0.5 || b.right > s.width + 0.5) say(`${b.name} leaves the screen`);
                     if (b.height < 40 || b.right - b.left < (s.width >= 20 * s.rem ? 36 : 40)) say(`${b.name} is ${Math.round(b.right - b.left)}x${Math.round(b.height)}`);
                     const next: any = s.bar[i + 1];
                     if (next && next.left - b.right < (b.name === "menu" || next.name === "menu" ? menuGap : 3)) say(`${b.name} and ${next.name} are ${(next.left - b.right).toFixed(1)}px apart`);
                  });
                  await p.screenshot({ path: `e2e-artifacts/header-text/${at}-${width}-text${text}.png` });
               }
               // the menu, at the narrowest: every row with its words
               await p.setViewportSize({ width: 320, height: 740 });
               const { menu } = await measure();
               if (!menu.length) continue;
               await p.locator("header .aun-menu-btn").click();
               for (const name of menu as string[]) {
                  const row = p.locator(name === "create" ? ".more-new" : `.aun-more-${name}`).filter({ visible: true }).first();
                  await expect(row).toHaveText(/\S/);
                  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40);
                  // two lines of words stay in their own row
                  expect(await row.evaluate((el: any) => { const words = document.createRange(); words.selectNodeContents(el); return words.getBoundingClientRect().height - el.getBoundingClientRect().height; }), "words outside the row").toBeLessThanOrEqual(1);
               }
               await p.screenshot({ path: `e2e-artifacts/header-text/${at}-320-text${text}-menu.png` });
               if (!signedOut) {
                  // Search closes the drawer and opens the same sheet, ready to type
                  await p.locator(".aun-more-search").click();
                  await expect(p.locator("dialog#drawer")).toBeHidden();
                  await expect(p.locator("#global-q")).toBeFocused();
               }
            }
            await context.close();
         }
         expect([...problems]).toEqual([]);
      } finally {
         await browser.close();
      }
   });
}

test("the header search cuts no mark of an Arabic letter, in the hint or typed", async ({ browser }) => {
   const context = await browser.newContext({ baseURL: ON, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 3, colorScheme: "dark" });
   const page = await context.newPage();
   await signIn(page, `${RUN}-marks`);
   await page.goto("/pages?lang=ar");
   const decoder = await context.newPage();
   // only the paint is made plain, so the letters can be measured: white on black, in the font of the input
   await page.addStyleTag({
      content: `.measure,.measure *{background:#000!important;border-color:#000!important;box-shadow:none!important;outline:0!important}
         .measure :not(input){visibility:hidden}.measure #global-q#global-q{color:#fff!important}.measure #global-q#global-q::placeholder{color:#fff!important;opacity:1!important}
         #whole{position:fixed;inset:0 0 auto;height:140px;padding:24px;background:#000;color:#fff;z-index:99999}`,
   });
   const letters = async (sel: string) => {
      const png = (await page.locator(sel).screenshot({ animations: "disabled", caret: "hide" })).toString("base64");
      return decoder.evaluate(async (data: string) => {
         const img = new window.Image();
         img.src = `data:image/png;base64,${data}`;
         await img.decode();
         const canvas = document.createElement("canvas");
         canvas.width = img.width;
         canvas.height = img.height;
         const ctx = canvas.getContext("2d");
         ctx.drawImage(img, 0, 0);
         const { data: px, width, height } = ctx.getImageData(0, 0, img.width, img.height);
         let top = -1;
         let bottom = -1;
         for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (px[(y * width + x) * 4] > 110) { if (top < 0) top = y; bottom = y; break; }
         return top < 0 ? 0 : bottom - top + 1;
      }, png);
   };
   const faults: string[] = [];
   for (const theme of ["fawanees", "lantern", "zujaj", "nahas"]) {
      await page.evaluate((t: string) => { document.documentElement.dataset.theme = t; }, theme);
      for (const text of ["أضف وسمًا", "أُصول", "إِيمان", "إِلى آخِرِ حُجَّة"]) {
         for (const how of ["hint", "typed"]) {
            await page.locator("#global-q").evaluate((el: any, [t, h]: string[]) => { el.value = h === "typed" ? t : ""; el.placeholder = h === "hint" ? t : ""; }, [text, how]);
            await page.evaluate(() => document.fonts.ready);
            if (text === "أُصول") await page.locator("header .aun-search").screenshot({ path: `e2e-artifacts/header-text/marks-${theme}-${how}.png` });
            await page.evaluate(() => document.querySelector("header .aun-search").classList.add("measure"));
            const drawn = await letters("#global-q");
            await page.evaluate((t: string) => {
               const { fontFamily, fontSize, fontWeight } = getComputedStyle(document.querySelector("#global-q"));
               const line = document.createElement("div");
               line.id = "whole";
               line.textContent = t;
               Object.assign(line.style, { fontFamily, fontSize, fontWeight, lineHeight: "70px" });
               document.querySelector("header.aun-header").append(line);
            }, text);
            const whole = await letters("#whole");
            await page.evaluate(() => { document.querySelector("#whole").remove(); document.querySelector(".measure").classList.remove("measure"); });
            expect(whole, "the text is drawn").toBeGreaterThan(10);
            // one device pixel is rounding
            if (drawn < whole - 1) faults.push(`${theme} ${how} «${text}»: ${drawn} of ${whole} pixels`);
         }
      }
   }
   await context.close();
   expect(faults).toEqual([]);
});
