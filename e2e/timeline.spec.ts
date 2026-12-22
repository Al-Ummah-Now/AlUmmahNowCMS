/**
 * Home timeline E2E (docs/FEED.md) against a deployed CMS: the Timeline screen in en/ar,
 * light/dark, desktop/phone with axe; pin, reorder by keyboard and buttons, hide, publish, remove and
 * add back as a draft; add a video through the picker, edit its date, publish; the post editor's switch. With WWW_URL
 * set, a CMS edit must reach www's home page (KV build + propagation): polled, never a fixed sleep.
 * Everything created carries a stamp and is removed in afterAll.
 */
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations, sessionPage, shot } from "./support/browser.ts";
import { ACCOUNTS, CMS_URL, hasCredentials, WWW_URL } from "./support/env.ts";
import { sessionCookie } from "./support/sessions.ts";

test.describe.configure({ mode: "serial" });
test.use({ reducedMotion: "reduce" });
test.skip(!hasCredentials, "QA_SEED_PASSWORD is not set");

const STAMP = `e2e${Date.now().toString(36)}`;
const posts: number[] = [];
const videoKeys: string[] = [];

let cookie = "";
async function api(method: string, path: string, body?: unknown) {
   if (!cookie) cookie = await sessionCookie(ACCOUNTS.admin);
   const res = await fetch(`${CMS_URL}${path}`, {
      method,
      headers: { cookie, origin: CMS_URL, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
   });
   return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}
const timeline = async (locale = "en") =>
   (await (await fetch(`${CMS_URL}/api/public/v1/timeline?locale=${locale}&limit=40&_=${Date.now()}`)).json()) as { pinned: { key: string }[]; items: { key: string; post?: { title: string } }[] };

async function newPost(title: string, slug: string): Promise<number> {
   const res = await api("POST", "/api/data/entity/posts", { slug, locale: "en", title, status: "published", tags: [], excerpt: `Excerpt ${STAMP}` });
   expect(res.status, JSON.stringify(res.json)).toBe(201);
   const id = (res.json!.data as { id: number }).id;
   posts.push(id);
   return id;
}

test.beforeAll(async () => {
   const where = encodeURIComponent(JSON.stringify({ slug: { $like: "tl-e2e*" } }));
   const old = await api("GET", `/api/data/entity/posts?where=${where}&select=id&limit=100`);
   for (const r of (old.json?.data as { id: number }[] | undefined) ?? []) await api("DELETE", `/api/data/entity/posts/${r.id}`);
});

test.afterAll(async () => {
   for (const key of videoKeys) await api("DELETE", `/admin/api/timeline/entries/${key}`).catch(() => undefined);
   for (const id of posts) {
      await api("PATCH", `/admin/api/timeline/entries/p${id}`, { pinned: false }).catch(() => undefined);
      await api("DELETE", `/api/data/entity/posts/${id}`).catch(() => undefined);
   }
});

const row = (page: Page, key: string) => page.locator(`li[data-key="${key}"]`);

test.describe("home timeline", () => {
   let a = 0;
   let b = 0;

   test("a published post joins the timeline; pin, reorder, hide, remove and add back", async ({ context, page }) => {
      a = await newPost(`Alpha ${STAMP}`, `tl-${STAMP}-a`);
      b = await newPost(`Beta ${STAMP}`, `tl-${STAMP}-b`);
      await expect.poll(async () => (await timeline()).items.map((x) => x.key), { timeout: 20_000 }).toEqual(expect.arrayContaining([`p${a}`, `p${b}`]));

      await sessionPage(context, page, ACCOUNTS.admin, "/timeline?locale=en");
      await expect(page.getByRole("heading", { level: 1, name: "Home timeline" })).toBeVisible();
      await expectNoAxeViolations(page);
      for (const id of [a, b]) {
         await row(page, `p${id}`).getByRole("button", { name: /^Pin to top:/ }).click();
         await expect(page.locator(`[data-pins] li[data-key="p${id}"]`)).toHaveCount(1, { timeout: 20_000 });
      }
      const pinnedKeys = () => page.locator("[data-pins] > li[data-key]").evaluateAll((els) => els.map((e) => e.getAttribute("data-key")));
      const before = await pinnedKeys();
      expect(before.slice(-2)).toEqual([`p${a}`, `p${b}`]);
      // Keyboard: Alt+↑ on Beta's Move up button moves it above Alpha; focus stays on the button.
      const up = row(page, `p${b}`).getByRole("button", { name: /^Move up:/ });
      await up.focus();
      await page.keyboard.press("Alt+ArrowUp");
      await expect(page.locator("[data-tl-live]")).toHaveText(/^Moved to \d+ of \d+\.$/);
      await expect(up).toBeFocused();
      expect((await pinnedKeys()).slice(-2)).toEqual([`p${b}`, `p${a}`]);
      await expect.poll(async () => (await timeline()).pinned.map((x) => x.key).slice(-2), { timeout: 20_000 }).toEqual([`p${b}`, `p${a}`]);
      // Buttons: Move down puts it back.
      await row(page, `p${b}`).getByRole("button", { name: /^Move down:/ }).click();
      await expect.poll(async () => (await timeline()).pinned.map((x) => x.key).slice(-2), { timeout: 20_000 }).toEqual([`p${a}`, `p${b}`]);
      await shot(page, "timeline-pinned");

      // Hide Alpha: listed for staff, gone from the public timeline.
      await page.reload();
      await row(page, `p${a}`).getByRole("button", { name: /^Hide:/ }).click();
      await expect(page.locator(`[data-drafts] li[data-key="p${a}"]`).locator("[data-draft-badge]")).toBeVisible();
      await expect(page.locator(".toast")).toContainText("Off the site. It is in Drafts.");
      await expect.poll(async () => (await timeline()).pinned.map((x) => x.key), { timeout: 20_000 }).not.toContain(`p${a}`);
      await row(page, `p${a}`).getByRole("button", { name: /^Publish:/ }).click();
      await expect(page.locator(`[data-pins] li[data-key="p${a}"]`)).toHaveCount(1); // back in its pinned place
      await expect(page.locator(".toast")).toContainText("Published.");
      for (const id of [a, b]) {
         await row(page, `p${id}`).getByRole("button", { name: /^Unpin:/ }).click();
         await expect(page.locator(`[data-pins] li[data-key="p${id}"]`)).toHaveCount(0, { timeout: 20_000 });
      }

      // Remove Beta (its "Show on home timeline" goes off), then add it back from the chooser.
      await row(page, `p${b}`).getByRole("button", { name: /^Remove from timeline:/ }).click();
      const confirm = page.getByRole("dialog", { name: "Remove from timeline" });
      await expect(confirm).toContainText("stays published in Articles");
      await confirm.getByRole("button", { name: "Remove from timeline" }).click();
      await expect(row(page, `p${b}`)).toHaveCount(0);
      await expect.poll(async () => (await timeline()).items.map((x) => x.key), { timeout: 20_000 }).not.toContain(`p${b}`);
      await page.getByRole("button", { name: "Add a post" }).click();
      const dlg = page.getByRole("dialog", { name: "Posts not on the timeline" });
      await dlg.getByLabel("Search by title").fill(`Beta ${STAMP}`);
      await dlg.getByRole("button", { name: `Add: Beta ${STAMP}` }).click();
      // A draft: in Drafts with the message and the focus on Publish, not on the site.
      const added = page.locator(`[data-drafts] li[data-key="p${b}"]`);
      await expect(added).toHaveCount(1, { timeout: 20_000 });
      await expect(page.locator(".toast")).toContainText("Added as a draft. Publish it when it's ready.");
      const publish = added.getByRole("button", { name: `Publish: Beta ${STAMP}` });
      await expect(publish).toBeFocused();
      await expect(publish).toBeInViewport();
      await expectNoAxeViolations(page);
      expect((await timeline()).items.map((x) => x.key)).not.toContain(`p${b}`);
      await publish.press("Enter");
      await expect(added).toHaveCount(0, { timeout: 20_000 });
      await expect.poll(async () => (await timeline()).items.map((x) => x.key), { timeout: 20_000 }).toContain(`p${b}`);
      // #170: Last changes shows the staff member's name when the account has one (e.g. stage seed), else their email.
      const actor = ((await page.locator(".aun-menu-who-name").first().textContent()) ?? "").trim() || ACCOUNTS.admin.email;
      await expect(page.locator(".tl-changes")).toContainText(actor);
   });

   test("the post editor's switch takes a post off the timeline", async ({ context, page }) => {
      await sessionPage(context, page, ACCOUNTS.admin, `/posts/${a}`);
      const sw = page.getByRole("checkbox", { name: "Show on home timeline" });
      await expect(sw).toBeChecked();
      await sw.uncheck();
      await page.locator('button[data-action="published"]').first().click();
      await page.waitForURL(/done=/);
      await expect.poll(async () => (await timeline()).items.map((x) => x.key), { timeout: 30_000 }).not.toContain(`p${a}`);
      await sessionPage(context, page, ACCOUNTS.admin, `/posts/${a}`);
      await expect(page.getByRole("checkbox", { name: "Show on home timeline" })).not.toBeChecked();
   });

   test("add a video through the picker: a draft, moved by its date, then published", async ({ context, page }) => {
      await sessionPage(context, page, ACCOUNTS.admin, "/timeline?locale=en");
      const dialog = page.getByRole("dialog", { name: "Choose a video" });
      const search = async () => {
         await page.getByRole("button", { name: "Add a video" }).click();
         await dialog.getByLabel("Search the videos platform").fill("qa");
         await dialog.getByLabel("Search the videos platform").press("Enter");
         await expect(dialog.locator("[data-picker-status]")).not.toHaveText(/Searching/, { timeout: 20_000 });
      };
      await search();
      const ids = (await dialog.locator("li[data-pick-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-pick-id")))).filter(Boolean) as string[];
      test.skip(ids.length === 0, "no public QA video matches the query");
      const pick = dialog.locator(`li[data-pick-id="${ids[0]}"]`);
      // The entry of a video already on the timeline: adding it again changes nothing and answers its key.
      const entry = async () => (await api("POST", "/admin/api/timeline/videos", { kind: "video", ref_id: ids[0], locale: "all" })).json!.data as { key: string; existing: boolean; draft: boolean };
      // Left there by a run that was stopped: the picker offers no "Choose" for it, so take it off first.
      if ((await pick.getAttribute("data-added")) !== null) {
         expect((await api("DELETE", `/admin/api/timeline/entries/${(await entry()).key}`)).status).toBe(200);
         await page.reload();
         await search();
      }
      // Only the status is read: the page reloads as soon as the video is added, and the body goes with it.
      const res = page.waitForResponse((r) => r.url().endsWith("/admin/api/timeline/videos"));
      await pick.getByRole("button", { name: /^Choose:/ }).click();
      expect((await res).status()).toBe(201);
      const { key, existing, draft } = await entry();
      videoKeys.push(key);
      expect({ existing, draft }).toEqual({ existing: true, draft: true });
      const r = row(page, key);
      await expect(r).toHaveCount(1, { timeout: 20_000 });
      const isPublic = async () => {
         const t = await timeline();
         return [...t.pinned, ...t.items].some((x) => x.key === key);
      };
      await expect(page.locator(`[data-drafts] li[data-key="${key}"]`)).toHaveCount(1);
      expect(await isPublic()).toBe(false);
      const moved = page.waitForResponse((x) => x.url().endsWith(`/admin/api/timeline/entries/${key}`) && x.request().method() === "PATCH");
      await r.getByLabel("Timeline date").fill("2001-02-03");
      await r.getByLabel("Timeline date").blur();
      expect((await moved).status()).toBe(200);
      await expect.poll(async () => (await api("GET", "/admin/api/timeline/status")).json?.data, { timeout: 30_000 }).toMatchObject({ pending: 0 });
      await page.goto(`/timeline?locale=en`);
      await expect(row(page, key).getByLabel("Timeline date")).toHaveValue("2001-02-03");

      // A long title in either script wraps: nothing in the row covers its buttons or runs out of it (owner report 2026-12-22).
      for (const width of [1440, 1100, 390]) {
         await page.setViewportSize({ width, height: 900 });
         const out = await row(page, key).evaluate((li) => {
            li.querySelector(".li-title")!.textContent = "هل يستحق التاريخ الإسلامي أن نثق به، وأسئلة أخرى | محمد إلهامي | 100 سؤال في التاريخ ".repeat(3);
            const box = li.getBoundingClientRect();
            const title = li.querySelector(".li-title")!.getBoundingClientRect();
            const parts = [...li.querySelectorAll("input, select, button, .li-title, .li-meta")].map((e) => ({ what: e.className || e.tagName, r: e.getBoundingClientRect() }));
            const hits = (r: { left: number; right: number; top: number; bottom: number }) => r.left < title.right && r.right > title.left && r.top < title.bottom - 1 && r.bottom > title.top + 1;
            return parts.filter(({ what, r }) => r.left < box.left - 1 || r.right > box.right + 1 || (what !== "li-title" && hits(r))).map((x) => x.what);
         });
         expect(out, `at ${width}px`).toEqual([]);
      }
      // Dated today so the public first page can show it; still a draft until Publish.
      expect((await api("PATCH", `/admin/api/timeline/entries/${key}`, { entry_date: new Date().toISOString() })).status).toBe(200);
      expect(await isPublic()).toBe(false);
      await page.reload();
      await row(page, key).getByRole("button", { name: /^Publish:/ }).click();
      await expect.poll(isPublic, { timeout: 20_000 }).toBe(true);
   });

   for (const [lang, mode] of [
      ["en", "light"],
      ["en", "dark"],
      ["ar", "light"],
      ["ar", "dark"],
   ] as const) {
      test(`screen in ${lang}, ${mode}: axe clean, RTL in Arabic`, async ({ context, page }) => {
         await sessionPage(context, page, ACCOUNTS.admin, `/timeline?locale=${lang}&lang=${lang}&mode=${mode}`);
         await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
         await expect(page.locator("[data-timeline]")).toBeVisible();
         await expectNoAxeViolations(page);
         await shot(page, `timeline-${lang}-${mode}`);
      });
   }

   test("an edit in the CMS reaches www's home page", async () => {
      test.skip(!WWW_URL, "WWW_URL is not set");
      const title = `Gamma ${STAMP}`;
      const id = await newPost(title, `tl-${STAMP}-c`);
      // KV build (queued, coalesced) + propagation (~60 s). A query string www doesn't key on
      // bypasses its HTML edge cache, so this reads KV.
      const home = async () => (await (await fetch(`${WWW_URL}/en/?e2e=${Date.now()}`)).text()).includes(title);
      await expect.poll(home, { timeout: 240_000, intervals: [5_000, 10_000] }).toBe(true);
      const renamed = `${title} edited`;
      expect((await api("PATCH", `/api/data/entity/posts/${id}`, { title: renamed })).status).toBe(200);
      await expect.poll(async () => (await (await fetch(`${WWW_URL}/en/?e2e=${Date.now()}`)).text()).includes(renamed), { timeout: 240_000, intervals: [5_000, 10_000] }).toBe(true);
   });
});
