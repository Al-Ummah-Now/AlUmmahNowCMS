/** Publish, Hide and Add on the Timeline screen: what is sent, and the message and focus after the reload. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initTimeline } from "../../src/admin/client/timeline.ts";
import { ADMIN_STRINGS } from "../../src/admin/i18n.ts";

const T = ADMIN_STRINGS.en.timeline;
const strings = { added: T.added, published: T.published, taken: T.taken, failed: "Failed" };
const draft = (key: string) => `<li data-key="${key}"><button data-publish>Publish</button><button data-pin="1">Pin</button></li>`;
const live = (key: string) => `<li data-key="${key}"><button data-hide>Hide</button></li>`;

/** The screen as the server renders it after a (re)load. */
function load(drafts: string[], items: string[]) {
   document.body.innerHTML = `<script type="application/json" id="i18n">${JSON.stringify(strings)}</script><div id="toasts" role="status"></div>
      <div data-timeline data-api="/admin/api/timeline"><ol data-drafts>${drafts.map(draft).join("")}</ol><h2 id="tl-items-h" tabindex="-1">On the timeline</h2><ol data-entries>${items.map(live).join("")}</ol></div>`;
   initTimeline();
}
const focusedKey = () => document.activeElement?.closest("li")?.dataset.key ?? document.activeElement?.id;
const settle = () => new Promise((r) => setTimeout(r));

describe("timeline drafts", () => {
   const fetched = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ data: {} }), { status: 200 }));
   const reload = vi.fn();
   beforeEach(() => {
      sessionStorage.clear();
      fetched.mockClear();
      reload.mockClear();
      vi.stubGlobal("fetch", fetched);
      vi.spyOn(location, "reload").mockImplementation(reload);
      Element.prototype.scrollIntoView = () => undefined;
   });
   afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
   });

   it("Publish sends hidden: false, then says so and moves to the next draft", async () => {
      load(["v1", "v2"], ["p1"]);
      document.querySelector<HTMLButtonElement>('li[data-key="v1"] [data-publish]')!.click();
      await settle();
      expect(fetched).toHaveBeenCalledTimes(1);
      expect(fetched.mock.calls[0][0]).toBe("/admin/api/timeline/entries/v1");
      expect(JSON.parse(String(fetched.mock.calls[0][1].body))).toEqual({ hidden: false });
      expect(reload).toHaveBeenCalledTimes(1);
      expect(history.scrollRestoration).toBe("manual"); // the reload must not undo the scroll to the focus
      load(["v2"], ["v1", "p1"]);
      expect(document.querySelector("#toasts")!.textContent).toBe("Published. It shows on the site within a minute.");
      expect(focusedKey()).toBe("v2");
      await settle();
      expect(history.scrollRestoration).toBe("auto");
      // Said once: the next load has no message.
      load(["v2"], ["v1", "p1"]);
      expect(document.querySelector("#toasts")!.textContent).toBe("");
   });

   it("publishing the last draft moves to the item, or to the list when it is on a later page", async () => {
      load(["v1"], ["p1"]);
      document.querySelector<HTMLButtonElement>("[data-publish]")!.click();
      await settle();
      const flash = sessionStorage.getItem("aun-tl-flash")!;
      load([], ["v1", "p1"]);
      expect(focusedKey()).toBe("v1");
      sessionStorage.setItem("aun-tl-flash", flash);
      load([], ["p1"]);
      expect(focusedKey()).toBe("tl-items-h");
   });

   it("Hide sends hidden: true and lands on the item's Publish button in Drafts", async () => {
      load(["v9"], ["p1"]);
      document.querySelector<HTMLButtonElement>("[data-hide]")!.click();
      await settle();
      expect(JSON.parse(String(fetched.mock.calls[0][1].body))).toEqual({ hidden: true });
      load(["p1", "v9"], []);
      expect(document.querySelector("#toasts")!.textContent).toBe("Off the site. It is in Drafts.");
      expect(focusedKey()).toBe("p1");
      expect(document.activeElement!.hasAttribute("data-publish")).toBe(true);
   });

   it("a refused Publish says so and does not reload", async () => {
      fetched.mockResolvedValueOnce(new Response("{}", { status: 500 }));
      load(["v1"], []);
      document.querySelector<HTMLButtonElement>("[data-publish]")!.click();
      await settle();
      expect(reload).not.toHaveBeenCalled();
      expect(document.querySelector("#toasts")!.textContent).toBe("Failed");
      expect(sessionStorage.length).toBe(0);
   });
});
