// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVersionPrompt, DISMISS_DURATION_MS, POLL_INTERVAL_MS } from "../../src/admin/client/version-prompt.ts";

describe("CMS Bunny-style new-version reload prompt (AUN-RELEASE-NOTES §5)", () => {
   beforeEach(() => {
      vi.useFakeTimers();
      sessionStorage.clear();
      document.head.innerHTML = '<meta name="app-version" content="v2026.12.11" />';
      document.body.innerHTML = "";
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
   });

   afterEach(() => {
      vi.useRealTimers();
   });

   it("shows the non-blocking bar when /version.json reports a newer version, never auto-reloads, and honours Later for 30 min or next version", async () => {
      let now = 1_000_000;
      let remoteVersion = "v2026.12.12";
      const reload = vi.fn();
      const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ version: remoteVersion }), { status: 200 }));

      const prompt = createVersionPrompt({
         fetchImpl: fetchImpl as unknown as typeof fetch,
         reload,
         onBeforeReload: async () => true,
         now: () => now,
         strings: { ready: "A new version of CMS is ready.", reload: "Reload", whatsNew: "What's new", later: "Later" },
      });

      // Advance 5 minutes -> polls automatically while visible
      now += POLL_INTERVAL_MS;
      await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);

      const bar = document.querySelector<HTMLElement>("[data-version-bar]");
      expect(bar).not.toBeNull();
      expect(bar?.getAttribute("role")).toBe("status");
      expect(bar?.textContent).toContain("A new version of CMS is ready.");
      expect(bar?.querySelector<HTMLAnchorElement>("[data-version-whats-new]")?.getAttribute("href")).toBe("/releases#v2026.12.12");
      expect(reload).not.toHaveBeenCalled();

      // Click Later -> hides for 30 minutes
      bar?.querySelector<HTMLButtonElement>("[data-version-later]")?.click();
      expect(document.querySelector("[data-version-bar]")).toBeNull();

      // Still hidden 10 minutes later for the same version
      now += 10 * 60_000;
      await prompt.check();
      expect(document.querySelector("[data-version-bar]")).toBeNull();

      // Reappears immediately if a newer version arrives
      remoteVersion = "v2026.12.12.2";
      now += 60_000;
      await prompt.check();
      expect(document.querySelector("[data-version-bar]")?.getAttribute("data-version-bar")).toBe("v2026.12.12.2");

      // Dismiss again, then verify it reappears after 30 minutes even for the same version
      document.querySelector<HTMLButtonElement>("[data-version-later]")?.click();
      now += DISMISS_DURATION_MS + 1000;
      await prompt.check();
      expect(document.querySelector("[data-version-bar]")).not.toBeNull();

      prompt.destroy();
   });

   it("asks the in-app confirm before reloading when unsaved changes exist and checks immediately on script asset load error", async () => {
      const now = 2_000_000;
      let allowReload = false;
      const onBeforeReload = vi.fn(async () => allowReload);
      const reload = vi.fn();
      const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ version: "v2026.12.13" }), { status: 200 }));

      const prompt = createVersionPrompt({
         fetchImpl: fetchImpl as unknown as typeof fetch,
         reload,
         onBeforeReload,
         now: () => now,
      });

      // Simulate a lazy script failing to load -> immediate check
      const script = document.createElement("script");
      document.head.append(script);
      script.dispatchEvent(new Event("error", { bubbles: false }));
      await vi.waitFor(() => expect(document.querySelector("[data-version-bar]")).not.toBeNull());

      // Click Reload while unsaved changes dialog says cancel
      const reloadBtn = document.querySelector<HTMLButtonElement>("[data-version-reload]")!;
      reloadBtn.click();
      await vi.waitFor(() => expect(onBeforeReload).toHaveBeenCalledTimes(1));
      expect(reload).not.toHaveBeenCalled();

      // Confirm -> reloads
      allowReload = true;
      reloadBtn.click();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

      prompt.destroy();
   });
});
