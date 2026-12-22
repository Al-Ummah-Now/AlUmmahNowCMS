/** Where the sign-in tab opened by an ended session finishes (src/admin/client/reauth.ts), and the channel it tells the editor on. */
export const REAUTHED_PATH = "/sso/reauthed";
export const REAUTHED_CHANNEL = "cms-session";
/** The CMS user id a staff page was made for, on each of its requests: another account's session is refused (src/index.ts). */
export const PAGE_USER_HEADER = "X-CMS-User";

/**
 * Open-redirect guard for `/sso/login?return=`. Only same-origin, absolute paths are allowed;
 * anything else (scheme, protocol-relative `//host`, backslashes, control chars, SSO loops) → "/".
 * The one /sso/ page allowed is REAUTHED_PATH, which only ever ends a sign-in.
 */
export function safeReturnPath(input: string | null | undefined): string {
   if (!input || input.length > 2048) return "/";
   if (!input.startsWith("/") || input.startsWith("//")) return "/";
   // Backslashes are normalized to "/" by browsers ("/\evil.com" → "//evil.com"); control chars can smuggle.
   if (/[\\\u0000-\u001f\u007f]/.test(input)) return "/";
   let url: URL;
   try {
      url = new URL(input, "https://cms.invalid");
   } catch {
      return "/";
   }
   if (url.origin !== "https://cms.invalid") return "/";
   if (url.pathname.startsWith("/sso/") && url.pathname !== REAUTHED_PATH) return "/";
   // Re-check AFTER normalization: "/.//evil.com" and "/a/..//evil.com" normalize to "//evil.com".
   const result = `${url.pathname}${url.search}${url.hash}`;
   if (!result.startsWith("/") || result.startsWith("//") || result.includes("\\")) return "/";
   return result;
}
