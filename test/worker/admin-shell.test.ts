import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetThemeCache, siteTheme } from "../../src/admin/prefs.ts";
import { cookiesOf, makeWorker, signIn } from "./helpers.ts";
import { brandHtml, envBadgeHtml, HEADER_ORDER, langButtonHtml, searchHtml } from "../../src/lib/fanous-nav/header.js";
import { drawerToggleHtml, modeLinksHtml } from "../../src/lib/header.ts";

async function session(roles: string[], id: string) {
   const { callback } = await signIn(roles, { id, email: `${id}@example.com` });
   return cookiesOf(callback);
}

const themeApi = (theme: unknown) => (url: URL) =>
   url.toString() === "https://admin.api.test/public/site-theme" ? Response.json({ theme }) : new Response("no", { status: 404 });

beforeEach(() => resetThemeCache());

describe("staff shell", () => {
   it("renders the overview for an editor: en/ltr, Fawanees by default, system mode, no People link", async () => {
      const cookie = await session(["Moderator"], "shell-ed");
      const res = await makeWorker()("/", { headers: { cookie } });
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toMatch(/^<!doctype html><html lang="en" dir="ltr" data-theme="fawanees" data-fanous-street-variant="[1-4]" class="dark">/);
      expect(html).toContain('aria-current="page"');
      expect(html).not.toContain('href="/people"');
      expect(html).toContain('href="/pages/new"');
      expect(html).toMatch(/<link rel="stylesheet" href="\/admin-assets\/theme-fawanees\.[0-9a-f]{8}\.css"/);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
   });

   it("sends the street variant in the HTML: random per request, pinned by the aun_street_variant cookie, no inline picker", async () => {
      const cookie = await session(["Moderator"], "shell-street");
      const f = makeWorker();
      const variant = async (extra = "") => /<html[^>]*\sdata-fanous-street-variant="([^"]*)"/.exec(await (await f("/", { headers: { cookie: cookie + extra } })).text())?.[1];
      const seen = new Set<string | undefined>();
      for (let i = 0; i < 16 && seen.size < 2; i++) seen.add(await variant());
      expect([...seen].every((v) => v !== undefined && /^[1-4]$/.test(v))).toBe(true);
      expect(seen.size).toBeGreaterThan(1);
      for (let i = 0; i < 3; i++) expect(await variant("; aun_street_variant=3")).toBe("3");
      expect(await variant("; aun_street_variant=9")).toMatch(/^[1-4]$/);
      expect(await (await f("/", { headers: { cookie } })).text()).not.toContain("__AUN_STREET_VARIANT__");
   });

   it("Arabic UI is rtl and remembered in a cookie; mode=light is remembered too", async () => {
      const cookie = await session(["Admin"], "shell-ar");
      const f = makeWorker();
      const res = await f("/?lang=ar&mode=light", { headers: { cookie } });
      const html = await res.text();
      expect(html).toMatch(/<html lang="ar" dir="rtl" data-theme="fawanees" data-mode="light" data-fanous-street-variant="[1-4]">/);
      expect(html).toContain("نظرة عامة");
      const set = res.headers.getSetCookie().join("\n");
      expect(set).toMatch(/cms_lang=ar/);
      expect(set).toMatch(/cms_mode=light/);
      const again = await (await f("/", { headers: { cookie: `${cookie}; cms_lang=ar; cms_mode=dark` } })).text();
      expect(again).toMatch(/<html lang="ar" dir="rtl" data-theme="fawanees" data-mode="dark" data-fanous-street-variant="[1-4]" class="dark">/);
   });

   it("Light / Dark with no System option: no choice follows the device; an old cms_mode=system is dropped", async () => {
      const cookie = await session(["Admin"], "shell-mode");
      const f = makeWorker();
      // nothing saved: no data-mode (the head script lets the device decide before paint)
      const first = await f("/", { headers: { cookie } });
      const html = await first.text();
      expect(html).toMatch(/<html lang="en" dir="ltr" data-theme="fawanees" data-fanous-street-variant="[1-4]" class="dark">/);
      expect(html).toContain('data-mode-toggle="light"');
      expect(html).toContain('data-mode-toggle="dark"');
      expect(html).toContain('aria-label="Switch to light mode"');
      expect(html).toContain('aria-label="Switch to dark mode"');
      // the shared header's toggle (src/lib/header.ts), exact Lucide markup from the vendored mode-toggle.js
      expect(html).toContain(modeLinksHtml("en", (k, val) => `/?${k}=${val}`));
      expect(html).not.toMatch(/mode=system|>System<|Device/);
      expect(first.headers.getSetCookie().join("\n")).not.toMatch(/cms_mode/);
      // ?mode=system is not a mode any more: ignored, nothing saved
      const sys = await f("/?mode=system", { headers: { cookie } });
      expect(await sys.text()).not.toContain("data-mode=");
      expect(sys.headers.getSetCookie().join("\n")).not.toMatch(/cms_mode=system/);
      // a "system" saved by an older release is cleared once; the device decides until the next click
      const old = await f("/", { headers: { cookie: `${cookie}; cms_mode=system` } });
      expect(await old.text()).not.toContain("data-mode=");
      expect(old.headers.getSetCookie().join("\n")).toMatch(/cms_mode=;.*Max-Age=0/i);
      // a click saves the choice
      const dark = await f("/?mode=dark", { headers: { cookie } });
      expect(await dark.text()).toMatch(/data-mode="dark" data-fanous-street-variant="[1-4]" class="dark"/);
      expect(dark.headers.getSetCookie().join("\n")).toMatch(/cms_mode=dark/);
   });

   it("wears the shared header (AlUmmahNow docs/design/NAV.md): the builders' markup, in the contract's order", async () => {
      const cookie = await session(["Admin"], "shell-header");
      const f = makeWorker();
      for (const lang of ["en", "ar"] as const) {
         const html = await (await f(`/pages?lang=${lang}&q=x`, { headers: { cookie } })).text();
         const header = html.slice(html.indexOf('<header class="aun-header aun-header-more cms-hd hd">'), html.indexOf("</header>") + 9);
         expect(header).not.toBe("");
         const brand = brandHtml({ lang, href: "/", app: lang === "ar" ? "المحتوى" : "Content" });
         const env = envBadgeHtml("qa", lang);
         const other = lang === "ar" ? "en" : "ar";
         // the language button keeps the screen and its query
         const langBtn = langButtonHtml({ lang, href: `/pages?lang=${other}&q=x` });
         const mode = modeLinksHtml(lang, (k, val) => `/pages?lang=${k === "lang" ? val : lang}&q=x${k === "mode" ? `&mode=${val}` : ""}`);
         for (const piece of [brand, env, langBtn, mode]) expect(header).toContain(piece);
         // the drawer toggle is the videos site's: a 40px .aun-icon-btn.aun-menu-btn with lucide menu, "Menu" / "القائمة"
         expect(header).toContain(drawerToggleHtml(lang));
         expect(drawerToggleHtml(lang)).toMatch(new RegExp(`^<button class="aun-icon-btn aun-menu-btn only-phone" type="button" data-open-drawer aria-label="${lang === "ar" ? "القائمة" : "Menu"}"`));
         expect(drawerToggleHtml(lang)).toContain('class="lucide lucide-menu"');
         // order: menu · brand · env · search (primary) · New · language · sun/moon · account
         const at = (s: string) => header.indexOf(s);
         const order = [at("data-open-drawer"), at(brand), at(env), at('class="aun-header-primary'), at('class="btn primary sm"'), at(langBtn), at(mode), at("aun-acct-btn")];
         expect(order.every((n) => n >= 0)).toBe(true);
         expect([...order].sort((a, b) => a - b)).toEqual(order);
         expect(HEADER_ORDER).toEqual(["menu", "brand", "env", "primary", "actions", "lang", "mode", "account"]);
         // no links to other sites in the bar (owner, 2026-11-15): the www/videos hosts appear only in the account menu
         const bar = header.replace(/<div class="aun-menu" role="menu">[\s\S]*?<\/details>/g, "");
         expect(bar).not.toMatch(/aun-apps|class="aun-app"|https:\/\/(www|videos)\.test/);
         // language and Light / Dark left the rail; the drawer has them only as the rows of larger text (NAV.md "Larger text")
         const after = html.slice(html.indexOf("</header>"));
         const more = after.slice(after.indexOf('<div class="more-group aun-more-menu"'), after.indexOf('<span class="rail-group">', after.indexOf('class="more-group')));
         for (const row of ["aun-more-search", "aun-more-mode mode-to-light", "aun-more-mode mode-to-dark", "aun-more-lang"]) expect(more).toContain(row);
         expect(more).toContain(`href="/pages?lang=${other}&amp;q=x"`);
         expect(after.replace(more, "")).not.toMatch(/hreflang=|data-mode-toggle/);
      }
   });

   it("the header search is the shared one (NAV.md \"Search\"): searchHtml's elements and classes, around the suggestions", async () => {
      const cookie = await session(["Admin"], "shell-search");
      const f = makeWorker();
      /**
       * The search's elements in order (the suggestions' own wrapper, list and status left out): tag, contract
       * classes and the attributes that make it work, the slot's id named "slot".
       */
      const ATTRS = ["popover", "popovertarget", "popovertargetaction", "method", "data-testid"];
      const skeleton = (markup: string) =>
         [...markup.matchAll(/<(button|div|form|input)\b([^>]*)>/g)]
            .map(([, tag, attrs]) => {
               const value = (a: string) => new RegExp(`\\s${a}="([^"]*)"`).exec(attrs)?.[1];
               const cls = (value("class") ?? "").split(" ").filter((c) => c.startsWith("aun-"));
               const kept = ATTRS.filter((a) => value(a) !== undefined).map((a) => `${a}=${a.startsWith("popovertarget") && a !== "popovertargetaction" ? "slot" : value(a)}`);
               if (tag === "form") kept.push(`role=${value("role")}`);
               if (tag === "button") kept.push(`type=${value("type")}`);
               return cls.length || kept.length ? [tag, ...cls].join(".") + " " + kept.join(" ") : "";
            })
            .filter(Boolean);
      for (const lang of ["en", "ar"] as const) {
         const html = await (await f(`/pages?lang=${lang}`, { headers: { cookie } })).text();
         const primary = html.slice(html.indexOf('<button type="button" class="aun-icon-btn aun-search-open"'), html.indexOf('<div class="aun-header-tools">'));
         expect(primary).not.toBe("");
         expect(skeleton(primary)).toEqual(skeleton(searchHtml({ lang, action: "/pages" })));
         // the field keeps the live suggestions and posts where the list's own search does
         expect(primary).toMatch(/<div class="ac" data-ac="content">/);
         expect(primary).toMatch(/<input id="global-q" class="aun-search-input"[^>]*role="combobox"/);
         expect(primary).toContain('action="/pages"');
         // the icon, the form and the back arrow carry the shared names; the placeholder is the CMS's own
         expect(primary).toContain(`data-testid="header-search-open" aria-label="${lang === "ar" ? "بحث" : "Search"}"`);
         expect(primary).toContain(`aria-label="${lang === "ar" ? "رجوع" : "Back"}"`);
         expect(primary).toContain(`placeholder="${lang === "ar" ? "ابحث في الصفحات والمقالات" : "Search pages and posts"}"`);
      }
   });

   it("the header has no environment badge in production", async () => {
      const cookie = await session(["Admin"], "shell-prod");
      const html = await (await makeWorker(undefined, { ENVIRONMENT: "production" })("/", { headers: { cookie } })).text();
      expect(html).toContain('class="aun-brand"');
      expect(html).not.toContain('class="aun-env"');
   });

   it("follows site.theme from the videos admin", async () => {
      const cookie = await session(["Admin"], "shell-theme");
      const html = await (await makeWorker(themeApi("nahas"))("/", { headers: { cookie } })).text();
      expect(html).toContain('data-theme="nahas"');
      expect(html).toContain("Nahas");
   });

   it("previews a theme with ?theme= outside production, and ?theme=site returns to the site theme", async () => {
      const cookie = await session(["Admin"], "shell-prev");
      const f = makeWorker();
      const res = await f("/?theme=zujaj", { headers: { cookie } });
      const html = await res.text();
      expect(html).toContain('data-theme="zujaj"');
      expect(html).toContain('class="preview-bar"');
      expect(res.headers.getSetCookie().join("\n")).toMatch(/cms_theme_preview=zujaj/);
      const back = await f("/?theme=site", { headers: { cookie: `${cookie}; cms_theme_preview=zujaj` } });
      expect(await back.text()).toContain('data-theme="fawanees"');
      expect(await (await f("/?theme=bogus", { headers: { cookie } })).text()).toContain('data-theme="fawanees"');
   });

   it("People is for admins only", async () => {
      const ed = await session(["Moderator"], "people-ed");
      const admin = await session(["Admin"], "people-admin");
      const f = makeWorker();
      expect((await f("/people", { headers: { cookie: ed } })).status).toBe(403);
      const ok = await f("/people", { headers: { cookie: admin } });
      expect(ok.status).toBe(200);
      const html = await ok.text();
      expect(html).toContain("people-admin@example.com");
      expect(html).toContain("people-ed@example.com");
   });

   it("People reaches everyone past the first page, and searches by email", async () => {
      const admin = await session(["Admin"], "zz-people-last");
      await env.DB.batch(Array.from({ length: 120 }, (_, i) => env.DB.prepare("INSERT INTO users (email, strategy, strategy_value, role) VALUES (?1, 'sso', ?1, 'editor')").bind(`aa-bulk-${String(i).padStart(3, "0")}@example.com`)));
      const f = makeWorker();
      const get = async (path: string) => (await f(path, { headers: { cookie: admin } })).text();
      const first = await get("/people");
      expect(first).toContain("aa-bulk-000@example.com");
      expect(first).not.toContain('anywhere">zz-people-last@example.com');
      expect(first).toContain('href="/people?page=2"');
      const seen = new Set<string>();
      for (let p = 1, html = first; ; html = await get(`/people?page=${++p}`)) {
         for (const m of html.matchAll(/anywhere">([^<]+@example\.com)</g)) {
            expect(seen.has(m[1])).toBe(false);
            seen.add(m[1]);
         }
         if (!html.includes('rel="next"')) break;
      }
      expect(seen.has("aa-bulk-119@example.com")).toBe(true);
      expect(seen.has("zz-people-last@example.com")).toBe(true);
      const found = await get("/people?q=ZZ-people-last");
      expect(found).toContain('anywhere">zz-people-last@example.com');
      expect(found).not.toContain("aa-bulk-");
      expect(await get("/people?q=nobody-here")).toContain("No matches.");
   });

   it("bknd's own admin UI is retired: /bknd and its assets are gone", async () => {
      const admin = await session(["Super Admin"], "bknd-admin");
      const f = makeWorker();
      const res = await f("/bknd", { headers: { cookie: admin } });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("/");
      expect((await f("/assets/main.js", { headers: { cookie: admin } })).status).toBe(404);
   });

   it("old bknd admin URLs redirect to the staff screens", async () => {
      const f = makeWorker();
      const loc = async (p: string) => (await f(p)).headers.get("location");
      expect(await loc("/data/entity/posts")).toBe("/posts");
      expect(await loc("/data/entity/pages/edit/7")).toBe("/pages/7");
      expect(await loc("/data/entity/curated_videos/edit/3")).toBe("/videos");
      expect(await loc("/media")).toBe("/library");
   });

   it("assets are public, immutable and typed", async () => {
      const cookie = await session(["Admin"], "shell-assets");
      const f = makeWorker();
      const html = await (await f("/", { headers: { cookie } })).text();
      for (const m of html.matchAll(/(?:href|src)="(\/admin-assets\/[^"]+)"/g)) {
         const res = await f(m[1]);
         expect(res.status).toBe(200);
         expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
         expect(res.headers.get("content-type")).toMatch(m[1].endsWith(".js") ? /javascript/ : /text\/css/);
      }
      expect((await f("/admin-assets/nope.css")).status).toBe(404);
   });
});

describe("siteTheme", () => {
   const ok = (theme: unknown) => (async () => Response.json({ theme })) as unknown as typeof fetch;
   it("reads a known theme and caches it for 30 s", async () => {
      expect(await siteTheme("https://a.test", ok("zujaj"), 1000)).toBe("zujaj");
      expect(await siteTheme("https://a.test", ok("nahas"), 2000)).toBe("zujaj");
      expect(await siteTheme("https://a.test", ok("nahas"), 40_000)).toBe("nahas");
   });
   it("keeps the last answer while reads fail, for a day", async () => {
      expect(await siteTheme("https://a.test", ok("nahas"), 40_000)).toBe("nahas");
      const down = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
      const unavailable = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch;
      const empty = (async () => Response.json(null)) as unknown as typeof fetch;
      // A read that fails keeps the last answer (for a day), never drops to the default
      expect(await siteTheme("https://a.test", unavailable, 80_000)).toBe("nahas");
      expect(await siteTheme("https://a.test", down, 120_000)).toBe("nahas");
      expect(await siteTheme("https://a.test", empty, 160_000)).toBe("nahas");
      expect(await siteTheme("https://a.test", ok("zujaj"), 200_000)).toBe("zujaj");
      // A builder theme is an answer: the default stands in, also while reads fail
      expect(await siteTheme("https://a.test", ok("eid-lights"), 240_000)).toBe("fawanees");
      expect(await siteTheme("https://a.test", unavailable, 280_000)).toBe("fawanees");
      expect(await siteTheme("https://a.test", ok("zujaj"), 320_000)).toBe("zujaj");
      expect(await siteTheme("https://a.test", down, 320_000 + 25 * 3_600_000)).toBe("fawanees");
      // Another environment's answer is not this one's
      expect(await siteTheme("https://other.test", down, 400_000)).toBe("fawanees");
   });

   it("falls back to Fawanees: unset URL, unknown value, error, network failure", async () => {
      expect(await siteTheme(undefined, ok("zujaj"))).toBe("fawanees");
      resetThemeCache();
      expect(await siteTheme("https://b.test", ok("neon"))).toBe("fawanees");
      resetThemeCache();
      expect(await siteTheme("https://c.test", (async () => new Response("x", { status: 500 })) as unknown as typeof fetch)).toBe("fawanees");
      resetThemeCache();
      expect(await siteTheme("https://d.test", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBe("fawanees");
   });
   it("production ignores the preview parameter", async () => {
      expect(env.ENVIRONMENT).toBe("qa");
      const cookie = await session(["Admin"], "shell-prod");
      const html = await (await makeWorker(undefined, { ENVIRONMENT: "production" })("/?theme=zujaj", { headers: { cookie } })).text();
      expect(html).toContain('data-theme="fawanees"');
      expect(html).not.toContain("preview-bar");
   });
});

describe("error-page family (AUDIT-2, the family's street and header)", () => {
   it("a signed-out 404 shows the lantern street (class and variant sent with the page) and Sign in", async () => {
      const res = await makeWorker()("/no-such-page-at-all", { headers: { accept: "text/html" } });
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toMatch(/<html lang="en" dir="ltr" data-theme="fawanees" data-fanous-street-variant="[1-4]" class="dark fanous-street">/);
      expect(html).toContain('data-testid="error-screen"');
      expect(html).toContain('href="/sso/login"');
   });

   it("a 404 seen with a session has no Sign in", async () => {
      const cookie = await session(["Moderator"], "ep-404-in");
      const html = await (await makeWorker()("/no-such-page-at-all", { headers: { accept: "text/html", cookie } })).text();
      expect(html).toContain('data-testid="error-screen"');
      expect(html).not.toContain('href="/sso/login"');
   });
});
