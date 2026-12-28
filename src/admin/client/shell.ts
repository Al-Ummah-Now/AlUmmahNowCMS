/** Shell behaviour: drawer, popover menus, session watcher. */
import { $, $$, coverBar, fitToViewport, sessionEnd } from "./dom.ts";
import { hasWork, leaveToSignIn } from "./reauth.ts";

export function initShell(): void {
   const drawer = $<HTMLDialogElement>("#drawer");
   const opener = $<HTMLButtonElement>("[data-open-drawer]");
   opener?.addEventListener("click", () => {
      drawer?.showModal();
      opener.setAttribute("aria-expanded", "true");
   });
   $("[data-close-drawer]")?.addEventListener("click", () => drawer?.close());
   // The Search row (larger text, NAV.md "Larger text"): the drawer closes, then the header's search sheet opens
   let toSearch = false;
   $("[data-drawer-search]")?.addEventListener("click", () => {
      toSearch = true;
      drawer?.close();
   });
   drawer?.addEventListener("close", () => {
      opener?.setAttribute("aria-expanded", "false");
      opener?.focus();
      if (toSearch) $<HTMLElement>("#hd-search")?.showPopover();
      toSearch = false;
   });
   drawer?.addEventListener("click", (e) => {
      if (e.target === drawer) drawer.close();
   });

   // Below 1024px the header's search is a sheet over the bar (the shared popover, NAV.md "Search"); opening,
   // Escape and the back arrow need no script. Script starts it where the bar starts (under a banner) and
   // puts the focus in its field.
   const searchSheet = $<HTMLElement>("#hd-search");
   let releaseSheet = () => {};
   searchSheet?.addEventListener("toggle", (e) => {
      releaseSheet();
      releaseSheet = () => {};
      if ((e as ToggleEvent).newState !== "open") return;
      releaseSheet = coverBar(searchSheet);
      $<HTMLInputElement>("#global-q")?.focus();
   });

   // <details data-pop> menus: one open at a time, close on outside click and Escape.
   const pops = $$<HTMLDetailsElement>("details[data-pop]");
   for (const d of pops) {
      d.addEventListener("toggle", () => {
         if (!d.open) return;
         for (const o of pops) if (o !== d) o.open = false;
         fitToViewport(d.querySelector<HTMLElement>(".aun-menu"));
      });
   }
   document.addEventListener("click", (e) => {
      for (const d of pops) if (d.open && !d.contains(e.target as Node)) d.open = false;
   });
   document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      for (const d of pops)
         if (d.open) {
            d.open = false;
            d.querySelector("summary")?.focus();
         }
   });

   // Session watcher: an expired session goes straight to SSO (silent while auth has a session). Never with
   // work on the page: it stays, and the next save offers the sign-in (src/admin/client/reauth.ts).
   let busy = false;
   const check = async () => {
      if (busy || hasWork()) return;
      busy = true;
      try {
         const r = await fetch("/api/auth/me", { credentials: "same-origin", headers: { accept: "application/json" } });
         // bknd answers /me with 403 for a guest too
         const end = sessionEnd(r.status, await r.json().catch(() => null)) ?? (r.status === 403 ? "signed-out" : null);
         // Asked again: typing may have started while this was on its way
         if (end && !hasWork()) leaveToSignIn(end);
      } catch {
         /* offline: try later */
      } finally {
         busy = false;
      }
   };
   addEventListener("focus", check);
   document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
   });
   setInterval(check, 5 * 60 * 1000);
}
