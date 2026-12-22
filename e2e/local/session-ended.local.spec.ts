/**
 * The session ends while an editor is typing (AlUmmahNow#719), against the local `wrangler dev` CMS: the edits
 * stay, "Your session ended" opens on save, the sign-in runs in a new tab, and the save lands by itself.
 * English and Arabic UI, axe on the dialog. SESSION_SHOTS=<dir> also saves dark review screenshots there.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STRINGS } from "../../src/admin/i18n.ts";
import { STRINGS } from "../../src/lib/i18n.ts";

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 8798}`;
const ON = `http://localhost:${process.env.CMS_ON_PORT ?? 8595}`;
const SHOTS = process.env.SESSION_SHOTS;
const RUN = `ses${Date.now().toString(36)}`;
const stamp = () => `${RUN}${test.info().project.name.slice(0, 1)}`;

test.describe.configure({ mode: "serial" });

const signInAs = (suffix: string) =>
   fetch(`${MOCK}/__as`, { method: "POST", body: JSON.stringify({ id: `e2e-ses-${suffix}`, email: `e2e-ses+${suffix}@example.test`, roles: ["Admin"] }) });

const shot = async (page: Page, name: string) => {
   if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${test.info().project.name}.png` });
};

for (const lang of ["en", "ar"] as const) {
   const T = ADMIN_STRINGS[lang];

   test(`${lang}: the session ends mid-edit, the edits survive and the save lands after signing in again`, async ({ page, context }) => {
      const me = `${stamp()}-${lang}`;
      await signInAs(me);
      await page.goto(`${ON}/sso/login?return=%2F`);
      await expect(page).toHaveURL(`${ON}/`);
      const res = await page.request.post(`${ON}/api/data/entity/posts`, { data: { status: "draft", slug: `ses-${me}`, locale: lang, title: "Before" }, headers: { origin: ON } });
      expect(res.status(), await res.text()).toBe(201);
      const { id } = ((await res.json()) as { data: { id: number } }).data;
      const title = lang === "ar" ? "عنوان جديد" : "A new title";

      await page.goto(`${ON}/posts/${id}?lang=${lang}&mode=dark`);
      await page.locator("#f-title").fill(title);
      await context.clearCookies({ name: "auth" });

      // Coming back to the tab checks the session: with edits on it, the page must stay
      const checked = page.waitForResponse((r) => r.url().includes("/api/"), { timeout: 2_000 }).catch(() => null);
      await page.evaluate("dispatchEvent(new Event('focus'))");
      expect(await checked).toBeNull();
      await expect(page.locator("#f-title")).toHaveValue(title);

      await page.locator('button[type=submit][data-action="draft"]').first().click();
      const dlg = page.getByRole("dialog", { name: T.common.sessionTitle });
      await expect(dlg).toBeVisible();
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).include("#session-dlg").analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      await shot(page, `session-ended-${lang}`);

      // Someone else's account first: nothing is saved under it
      const signIn = dlg.getByRole("link", { name: T.common.sessionSignIn });
      await signInAs(`${me}-other`);
      const [wrong] = await Promise.all([context.waitForEvent("page"), signIn.click()]);
      await expect(dlg.locator("[data-session-other]")).toBeVisible();
      await expect(dlg.getByRole("link", { name: T.common.sessionSwitch })).toHaveAttribute("href", /^\/sso\/accounts\?return=/);
      await shot(page, `session-other-account-${lang}`);
      if (!wrong.isClosed()) await wrong.close();
      // Put off, then saved again: still not under the other account, whose session is live by now
      await dlg.getByRole("button", { name: T.common.sessionLater }).click();
      await page.locator('button[type=submit][data-action="draft"]').first().click();
      await expect(dlg.locator("[data-session-other]")).toBeVisible();
      const untouched = (await (await page.request.get(`${ON}/api/data/entity/posts/${id}`)).json()) as { data: { title: string } };
      expect(untouched.data.title).toBe("Before");

      // Then their own (auth's chooser is not part of the mock: the plain sign-in stands in for it)
      await signInAs(me);
      const tab = await context.newPage();
      // The page as it reads where the browser doesn't let it close itself
      await tab.addInitScript("window.close = () => {}");
      await tab.goto(`${ON}/sso/login?return=${encodeURIComponent(`/sso/reauthed?lang=${lang}`)}`);
      await expect(tab.getByRole("heading", { name: STRINGS[lang].reauthedTitle })).toBeVisible();
      await shot(tab, `signed-in-again-${lang}`);
      await tab.close();

      await expect(page.getByText(T.content.draftSaved)).toBeVisible();
      const saved = (await (await page.request.get(`${ON}/api/data/entity/posts/${id}`)).json()) as { data: { title: string } };
      expect(saved.data.title).toBe(title);
   });
}
