/**
 * An ended session never costs the editor their work (AlUmmahNow#719).
 *
 * When a request is refused because the session ended (dom.ts `request`), the page stays: #session-dlg offers
 * a sign-in in a new tab. That tab ends on /sso/reauthed, which says so on a same-origin BroadcastChannel; the
 * dialog closes and the refused request is sent once more. The session gate answers before any handler, so a
 * refused save was not applied and the second send cannot apply it twice.
 *
 * A page nobody typed on just goes through /sso/login, as before (silent while auth has a browser session).
 */
import { REAUTHED_CHANNEL, REAUTHED_PATH } from "../../lib/return-path.ts";
import { ask, leaveReason } from "./dialogs.ts";
import { $, onSessionEnded, type SessionEnd } from "./dom.ts";

let typed = false;
let open: Promise<boolean> | null = null;

/** Something on this page would be lost by leaving it: a guard says so, or a field was typed in (not a search box). */
export const hasWork = (): boolean => typed || leaveReason() !== null;

const here = (): string => encodeURIComponent(location.pathname + location.search);

/** Leaves for the sign-in, or for "Passkey needed", and comes back to this page. */
export function leaveToSignIn(end: SessionEnd): void {
   location.replace(end === "passkey" ? `/sso/passkey-needed?return=${here()}` : `/sso/login?return=${here()}`);
}

/** The signed-in user's id, or null (no session, offline). */
async function currentUser(): Promise<string | null> {
   try {
      const res = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
      if (!res.ok) return null;
      const { user } = (await res.json()) as { user?: { id?: unknown } | null };
      return user?.id === undefined || user.id === null ? null : String(user.id);
   } catch {
      return null;
   }
}

/** Resolves true once this page's own account is signed in again, false when the editor puts it off. */
async function askSignIn(end: SessionEnd): Promise<boolean> {
   const dlg = $<HTMLDialogElement>("#session-dlg");
   if (!dlg) return false;
   const link = $<HTMLAnchorElement>("[data-session-sign-in]", dlg)!;
   const other = $("[data-session-other]", dlg)!;
   const back = encodeURIComponent(`${REAUTHED_PATH}?lang=${document.documentElement.lang === "ar" ? "ar" : "en"}`);
   link.href = end === "passkey" ? `/sso/passkey-needed?return=${back}` : `/sso/login?return=${back}`;
   link.dataset.signIn ??= link.textContent ?? "";
   link.textContent = link.dataset.signIn;
   other.hidden = true;

   const check = async () => {
      const id = await currentUser();
      if (id === null || !dlg.open) return;
      if (id === dlg.dataset.user) return dlg.close("signed-in");
      // Another account: its session must not save this one's edit. Choose the right one instead.
      other.hidden = false;
      link.href = `/sso/accounts?return=${back}`;
      link.textContent = link.dataset.switch ?? "";
   };
   const channel = new BroadcastChannel(REAUTHED_CHANNEL);
   channel.addEventListener("message", check);
   // Signed in some other way (another CMS tab): coming back to this one is enough
   addEventListener("focus", check);
   try {
      const answer = ask(dlg);
      // Refused because the browser already holds another account's session: say so at once
      void check();
      return (await answer) === "signed-in";
   } finally {
      channel.close();
      removeEventListener("focus", check);
   }
}

/** Several requests refused at once share one dialog. */
export function signInAgain(end: SessionEnd): Promise<boolean> {
   open ??= askSignIn(end).finally(() => {
      open = null;
   });
   return open;
}

export function initReauth(): void {
   document.addEventListener(
      "input",
      (e) => {
         const t = e.target as HTMLElement | null;
         if (!t?.closest("input,textarea,select,[contenteditable]") || t.closest('[type="search"],[role="search"]')) return;
         typed = true;
      },
      true,
   );
   onSessionEnded(async (end, method) => {
      // Only reading, with nothing to lose: sign in and come back
      if (method === "GET" && !hasWork()) {
         leaveToSignIn(end);
         return false;
      }
      return signInAgain(end);
   });
}
