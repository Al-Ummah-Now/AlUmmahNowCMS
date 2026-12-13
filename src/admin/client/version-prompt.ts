/**
 * Unified Bunny-style "New version" reload prompt (AUN-RELEASE-NOTES §5).
 *
 * - Reads the loaded build version from `<meta name="app-version">`.
 * - Polls `/version.json` every 5 minutes while visible, on window focus / visibilitychange,
 *   and immediately when a lazy chunk or script/CSS asset fails to load.
 * - Shows a non-blocking `role="status"` bar with Reload, What's new (staff), and Later (30 min
 *   or until a newer version arrives). Never auto-reloads.
 * - If the page has unsaved changes or an upload in progress, Reload opens the app's in-app
 *   LeaveDialog first (no browser prompt).
 */
import { askLeave, leaveReason } from "./dialogs.ts";
import { strings } from "./dom.ts";

export const POLL_INTERVAL_MS = 5 * 60 * 1000;
export const DISMISS_DURATION_MS = 30 * 60 * 1000;
export const PASSIVE_THROTTLE_MS = 15 * 1000;
const DISMISS_STORAGE_KEY = "aun_version_dismissed";

export interface VersionPromptStrings {
   ready: string;
   reload: string;
   whatsNew?: string;
   later: string;
}

export interface DismissState {
   version: string;
   until: number;
}

export function readDismissed(): DismissState | null {
   try {
      const raw = sessionStorage.getItem(DISMISS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<DismissState>;
      if (typeof parsed.version === "string" && typeof parsed.until === "number") {
         return { version: parsed.version, until: parsed.until };
      }
   } catch {
      /* storage unavailable */
   }
   return null;
}

export function writeDismissed(state: DismissState): void {
   try {
      sessionStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(state));
   } catch {
      /* storage unavailable */
   }
}

export function isDismissedFor(version: string, now: number, state: DismissState | null): boolean {
   if (!state) return false;
   return state.version === version && now < state.until;
}

export function isChunkOrAssetError(event: Event | PromiseRejectionEvent): boolean {
   if ("reason" in event) {
      const msg = String((event as PromiseRejectionEvent).reason ?? "");
      return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg);
   }
   const target = event.target as HTMLElement | null;
   if (!target || typeof target.tagName !== "string") return false;
   const tag = target.tagName.toUpperCase();
   if (tag === "SCRIPT") return true;
   if (tag === "LINK" && (target as HTMLLinkElement).rel === "stylesheet") return true;
   return false;
}

export interface VersionPromptOptions {
   endpoint?: string;
   loadedVersion?: string;
   strings?: VersionPromptStrings;
   whatsNewHref?: (version: string) => string | null;
   onBeforeReload?: () => Promise<boolean>;
   reload?: () => void;
   fetchImpl?: typeof fetch;
   now?: () => number;
}

export function createVersionPrompt(opts: VersionPromptOptions = {}): {
   check: (force?: boolean) => Promise<void>;
   destroy: () => void;
} {
   const meta = document.querySelector<HTMLMetaElement>('meta[name="app-version"]');
   const loaded = (opts.loadedVersion ?? meta?.content ?? "").trim();
   const endpoint = opts.endpoint ?? "/version.json";
   const fetchImpl = opts.fetchImpl ?? fetch;
   const nowFn = opts.now ?? Date.now;
   const reload = opts.reload ?? (() => location.reload());
   const onBeforeReload =
      opts.onBeforeReload ??
      (async () => {
         const reason = leaveReason();
         return reason ? askLeave(reason) : true;
      });
   const shellStrings = strings<{ vp?: VersionPromptStrings }>("i18n-shell");
   const T: VersionPromptStrings = opts.strings ??
      shellStrings.vp ?? {
         ready: "A new version of CMS is ready.",
         reload: "Reload",
         whatsNew: "What's new",
         later: "Later",
      };

   let memoryDismissed: DismissState | null = null;
   let bar: HTMLElement | null = null;
   let shownVersion: string | null = null;
   let inFlight = false;
   let lastCheckedAt = 0;

   const currentDismissed = () => readDismissed() ?? memoryDismissed;

   const hideBar = () => {
      bar?.remove();
      bar = null;
      shownVersion = null;
   };

   const showBar = (newVersion: string) => {
      if (bar && shownVersion === newVersion) return;
      hideBar();
      shownVersion = newVersion;

      const root = document.createElement("div");
      root.className = "aun-version-bar";
      root.setAttribute("role", "status");
      root.setAttribute("aria-live", "polite");
      root.dataset.versionBar = newVersion;

      const msgWrap = document.createElement("div");
      msgWrap.className = "aun-version-bar-msg";

      const ic = document.createElement("span");
      ic.className = "aun-version-bar-ic";
      ic.setAttribute("aria-hidden", "true");
      ic.innerHTML =
         '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/></svg>';

      const text = document.createElement("span");
      text.textContent = T.ready;
      msgWrap.append(ic, text);

      const actions = document.createElement("div");
      actions.className = "aun-version-bar-actions";

      const reloadBtn = document.createElement("button");
      reloadBtn.type = "button";
      reloadBtn.className = "btn primary sm";
      reloadBtn.dataset.versionReload = "1";
      reloadBtn.textContent = T.reload;
      reloadBtn.addEventListener("click", async () => {
         reloadBtn.disabled = true;
         try {
            if (await onBeforeReload()) reload();
            else reloadBtn.disabled = false;
         } catch {
            reloadBtn.disabled = false;
         }
      });
      actions.append(reloadBtn);

      const whatsNewUrl = opts.whatsNewHref ? opts.whatsNewHref(newVersion) : /^v\d{4}\./.test(newVersion) ? `/releases#${encodeURIComponent(newVersion)}` : "/releases";
      if (T.whatsNew && whatsNewUrl) {
         const link = document.createElement("a");
         link.className = "btn sm";
         link.href = whatsNewUrl;
         link.dataset.versionWhatsNew = "1";
         link.textContent = T.whatsNew;
         actions.append(link);
      }

      const laterBtn = document.createElement("button");
      laterBtn.type = "button";
      laterBtn.className = "btn ghost sm aun-vp-later";
      laterBtn.dataset.versionLater = "1";
      laterBtn.textContent = T.later;
      laterBtn.addEventListener("click", () => {
         const state: DismissState = { version: newVersion, until: nowFn() + DISMISS_DURATION_MS };
         memoryDismissed = state;
         writeDismissed(state);
         hideBar();
      });
      actions.append(laterBtn);

      root.append(msgWrap, actions);
      document.body.append(root);
      bar = root;
   };

   const check = async (force = false): Promise<void> => {
      if (!loaded || inFlight) return;
      const now = nowFn();
      if (!force && lastCheckedAt && now - lastCheckedAt < PASSIVE_THROTTLE_MS) return;
      inFlight = true;
      lastCheckedAt = now;
      try {
         const res = await fetchImpl(endpoint, { cache: "no-store", headers: { Accept: "application/json" } });
         if (!res.ok) return;
         const data = (await res.json().catch(() => null)) as { version?: unknown } | null;
         const remote = typeof data?.version === "string" ? data.version.trim() : "";
         if (!remote || remote === loaded) return;
         if (!force && isDismissedFor(remote, nowFn(), currentDismissed())) return;
         showBar(remote);
      } catch {
         /* offline or transient failure: try again on the next trigger */
      } finally {
         inFlight = false;
      }
   };

   const onFocus = () => {
      if (document.visibilityState === "visible") void check(false);
   };
   const onVisibility = () => {
      if (document.visibilityState === "visible") void check(false);
   };
   const onAssetError = (e: Event) => {
      if (isChunkOrAssetError(e)) void check(true);
   };
   const onRejection = (e: PromiseRejectionEvent) => {
      if (isChunkOrAssetError(e)) void check(true);
   };

   const timer = setInterval(() => {
      if (document.visibilityState === "visible") void check(false);
   }, POLL_INTERVAL_MS);

   addEventListener("focus", onFocus);
   document.addEventListener("visibilitychange", onVisibility);
   addEventListener("error", onAssetError, true);
   addEventListener("unhandledrejection", onRejection);

   return {
      check,
      destroy() {
         clearInterval(timer);
         removeEventListener("focus", onFocus);
         document.removeEventListener("visibilitychange", onVisibility);
         removeEventListener("error", onAssetError, true);
         removeEventListener("unhandledrejection", onRejection);
         hideBar();
      },
   };
}

export function initVersionPrompt(): void {
   createVersionPrompt();
}
