/**
 * An ended session never loses work (src/admin/client/reauth.ts, AlUmmahNow#719): a refused save waits for the
 * sign-in and is sent once more, for the same account only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../../src/admin/client/dom.ts";
import { hasWork, initReauth } from "../../src/admin/client/reauth.ts";
import { ADMIN_STRINGS } from "../../src/admin/i18n.ts";
import { SessionDialog } from "../../src/admin/ui/dialogs.tsx";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const dlg = () => document.getElementById("session-dlg") as HTMLDialogElement;
const link = () => dlg().querySelector("a")!.getAttribute("href");

/** The server: `ended` refuses everything; `me` is the account the browser is signed in with. */
let ended: boolean;
let refusal: [number, unknown];
let me: string;
let sent: { method: string; body: unknown }[];
let replace: ReturnType<typeof vi.fn>;

const signedInAs = (id: string) => {
   ended = false;
   me = id;
   new BroadcastChannel("cms-session").postMessage("signed-in");
};

initReauth();

beforeEach(() => {
   ended = true;
   refusal = [401, { error: "unauthorized" }];
   me = "7";
   sent = [];
   document.body.innerHTML = `<input id="title"><input id="q" type="search">${String(SessionDialog({ v: { t: ADMIN_STRINGS.en, user: { id: "7", email: "ed@example.test" } } }))}`;
   replace = vi.spyOn(location, "replace").mockImplementation(() => {}) as never;
   vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
         if (ended) return json(...refusal);
         if (url === "/api/auth/me") return json(200, { user: { id: Number(me) } });
         // As resolveSession does (src/index.ts)
         if ((init.headers as Record<string, string>)["X-CMS-User"] !== me) return json(401, { error: "unauthorized" });
         sent.push({ method: init.method!, body: init.body });
         return json(200, { ok: true });
      }),
   );
});
afterEach(() => {
   vi.unstubAllGlobals();
   vi.restoreAllMocks();
});

describe("a request refused because the session ended", () => {
   it("reading, with nothing typed: signs in and comes back, no dialog", async () => {
      expect(hasWork()).toBe(false);
      document.querySelector("#q")!.dispatchEvent(new Event("input", { bubbles: true }));
      await expect(api("GET", "/admin/api/x")).rejects.toBeInstanceOf(ApiError);
      expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/sso\/login\?return=/));
      expect(dlg().open).toBe(false);
   });

   it("a save: the page stays, and after the sign-in it is sent exactly once", async () => {
      const save = api("PATCH", "/api/data/entity/posts/1", { title: "Mine" });
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      expect(replace).not.toHaveBeenCalled();
      expect(link()).toBe("/sso/login?return=%2Fsso%2Freauthed%3Flang%3Den");
      signedInAs("7");
      await expect(save).resolves.toEqual({ ok: true });
      expect(dlg().open).toBe(false);
      expect(sent).toEqual([{ method: "PATCH", body: '{"title":"Mine"}' }]);
   });

   it("two saves at once share the dialog, and each is sent once", async () => {
      const both = Promise.all([api("POST", "/a", { n: 1 }), api("POST", "/b", { n: 2 })]);
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      signedInAs("7");
      await both;
      expect(sent.map((s) => s.body).sort()).toEqual(['{"n":1}', '{"n":2}']);
   });

   it("a different account signed in: the edit is not saved under it", async () => {
      const save = api("PATCH", "/x", {});
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      signedInAs("8");
      await vi.waitFor(() => expect(dlg().querySelector<HTMLElement>("[data-session-other]")!.hidden).toBe(false));
      expect(sent).toEqual([]);
      expect(link()).toMatch(/^\/sso\/accounts\?return=/);
      signedInAs("7");
      await save;
      expect(sent).toHaveLength(1);
   });

   it("a different account signed in, then Not now: the next save is still not sent under it", async () => {
      const first = api("PATCH", "/x", {});
      first.catch(() => {});
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      signedInAs("8");
      await vi.waitFor(() => expect(dlg().querySelector<HTMLElement>("[data-session-other]")!.hidden).toBe(false));
      dlg().close("later");
      await expect(first).rejects.toMatchObject({ status: 401 });
      const next = api("PATCH", "/x", {});
      // Straight to "a different account", with no new sign-in needed to find out
      await vi.waitFor(() => expect(link()).toMatch(/^\/sso\/accounts/));
      await vi.waitFor(() => expect(dlg().querySelector<HTMLElement>("[data-session-other]")!.hidden).toBe(false));
      expect(sent).toEqual([]);
      signedInAs("7");
      await next;
      expect(sent).toHaveLength(1);
   });

   it("Not now: the save fails as refused, and the next one asks again", async () => {
      for (let i = 0; i < 2; i++) {
         const save = api("PATCH", "/x", {});
         save.catch(() => {});
         await vi.waitFor(() => expect(dlg().open).toBe(true));
         dlg().close("later");
         await expect(save).rejects.toMatchObject({ status: 401 });
      }
   });

   it("a passkey deadline passed: leads to Passkey needed", async () => {
      refusal = [403, { error: "passkey_required" }];
      const save = api("PATCH", "/x", {});
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      expect(link()).toMatch(/^\/sso\/passkey-needed\?return=%2Fsso%2Freauthed/);
      signedInAs("7");
      await save;
   });

   it("a plain 403 (this account may not) never asks", async () => {
      refusal = [403, { error: "forbidden" }];
      await expect(api("DELETE", "/x")).rejects.toMatchObject({ status: 403 });
      expect(dlg().open).toBe(false);
   });

   it("once something is typed, even reading keeps the page", async () => {
      document.querySelector("#title")!.dispatchEvent(new Event("input", { bubbles: true }));
      expect(hasWork()).toBe(true);
      const read = api("GET", "/x");
      await vi.waitFor(() => expect(dlg().open).toBe(true));
      expect(replace).not.toHaveBeenCalled();
      signedInAs("7");
      await read;
   });
});
