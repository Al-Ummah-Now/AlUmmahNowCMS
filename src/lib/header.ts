/**
 * The CMS header, the same as every Al Ummah Now app's (AlUmmahNow docs/design/NAV.md "Header";
 * owner 2026-11-14: "UNIFY"). The pieces come from the shared builders (src/lib/fanous-nav/header.js,
 * a byte-identical copy checked by `npm run check:fanous`) and are styled by the shared aun-nav.css
 * (NAV_CSS). Every CMS page uses them: the staff shell (src/admin/ui/layout.tsx), the themed pages
 * outside it (src/admin/ui/gate.tsx) and the plain status pages (src/lib/pages.ts).
 *
 * Order: [drawer toggle] brand · QA/STAGE · search · New · language · sun/moon · account (or Sign in).
 * No links to other sites in the bar (owner, 2026-11-15): the logo leads to the CMS home, and the
 * other apps are in the account menu's "Al Ummah Now apps".
 */
import { BACK_ICON_BODY, HEADER_LABELS, LANG_ICON_BODY, MENU_ICON_BODY, SEARCH_ICON_BODY, brandHtml, envBadgeHtml, escapeHtml, langButtonHtml, menuButtonHtml, signInHtml } from "./fanous-nav/header.js";
import { MODE_ICON_ATTRS, modeIconSvg, modeToggleLabel } from "./fanous-nav/mode-toggle.js";

export type HeaderLang = "en" | "ar";

/** The brand's second line: the CMS's name among the apps (NAV.md: "Content"). */
export const CMS_APP_NAME: Record<HeaderLang, string> = { en: "Content", ar: "المحتوى" };

/** The same page with one query parameter changed (language, appearance): path and query are kept. */
export function withQuery(path: string, search: string, key: string, value: string): string {
   const q = new URLSearchParams(search);
   q.set(key, value);
   return `${samePath(path)}?${q.toString()}`;
}

/**
 * The request path as a same-origin link. A path like `//evil.example` (a request for
 * `https://cms…//evil.example`) or one with backslashes would otherwise become a link to another
 * site; leading slashes and backslashes collapse to one `/`.
 */
export function samePath(path: string): string {
   const p = path.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\\/g, "/").replace(/^\/+/, "/");
   return p.startsWith("/") ? p : "/";
}

/** Builds a link to this page with one parameter changed (`withQuery`, or a page's own rule). */
export type ParamLink = (key: string, value: string) => string;

/**
 * Slot 1 on phones (below 768px, where the rail leaves): the drawer toggle, the videos site's own
 * (a 40px `.aun-icon-btn.aun-menu-btn` with lucide `menu`, the contract's MENU_ICON_BODY, named "Menu" /
 * "القائمة" from HEADER_LABELS). It opens the navigation drawer (`<dialog id="drawer">`,
 * client/shell.ts), so it is not the contract's popover menuButtonHtml.
 */
export function drawerToggleHtml(lang: HeaderLang): string {
   const label = escapeHtml(HEADER_LABELS[lang].menu);
   return (
      `<button class="aun-icon-btn aun-menu-btn only-phone" type="button" data-open-drawer aria-label="${label}" title="${label}" aria-controls="drawer" aria-expanded="false">` +
      `<svg ${MODE_ICON_ATTRS} class="lucide lucide-menu" aria-hidden="true" focusable="false">${MENU_ICON_BODY}</svg></button>`
   );
}

/**
 * The header search's shared pieces (AlUmmahNow docs/design/NAV.md "Search"), the same markup as the builders'
 * searchHtml(): the icon that opens the slot as a sheet below 1024px, the sheet's back arrow and the submit
 * segment's icon. The form between them is the CMS's own, because it carries the live suggestions
 * (ui/autocomplete.tsx); test/worker/admin-shell.test.ts holds its classes to searchHtml's.
 */
const navIcon = (name: string, body: string) => `<svg ${MODE_ICON_ATTRS} class="lucide lucide-${name}" aria-hidden="true" focusable="false">${body}</svg>`;
export const SEARCH_ICON_SVG = navIcon("search", SEARCH_ICON_BODY);

export function headerSearchOpenHtml(lang: HeaderLang, slot: string): string {
   const l = escapeHtml(HEADER_LABELS[lang].search);
   return (
      `<button type="button" class="aun-icon-btn aun-search-open" popovertarget="${escapeHtml(slot)}" data-testid="header-search-open" ` +
      `aria-label="${l}" title="${l}">${SEARCH_ICON_SVG}</button>`
   );
}

export function headerSearchBackHtml(lang: HeaderLang, slot: string): string {
   const l = escapeHtml(HEADER_LABELS[lang].back);
   return (
      `<button type="button" class="aun-search-back" popovertarget="${escapeHtml(slot)}" popovertargetaction="hide" data-testid="header-search-back" ` +
      `aria-label="${l}" title="${l}">${navIcon("arrow-left", BACK_ICON_BODY)}</button>`
   );
}

/** Slots 2 and 3: the logo lockup (to the CMS home) and the QA / STAGE badge (none in production). */
export function headerBrandHtml(lang: HeaderLang, environment: string | undefined): string {
   return brandHtml({ lang, href: "/", app: CMS_APP_NAME[lang] }) + envBadgeHtml(environment, lang);
}

/**
 * Slot 8, Light / Dark: the shared button's classes, icon and name. The CMS decides the mode on the
 * server (`?mode=` saved in cms_mode, so it works without script), and with nothing saved the device
 * decides before paint, so both links are rendered and CSS shows the one for the mode on screen
 * (`html.dark`): the sun ("Switch to light mode") in dark mode, the moon in light.
 */
export function modeLinksHtml(lang: HeaderLang, link: ParamLink): string {
   const one = (to: "light" | "dark") => {
      const label = escapeHtml(modeToggleLabel(lang, to === "light"));
      return (
         `<a class="aun-icon-btn aun-mode mode-to-${to}" href="${escapeHtml(link("mode", to))}" data-mode-toggle="${to}" data-testid="mode-to-${to}" ` +
         `aria-label="${label}" title="${label}">${modeIconSvg(to === "light" ? "sun" : "moon")}</a>`
      );
   };
   return one("light") + one("dark");
}

/**
 * The language button (the other language's own name; `?lang=` saved in cms_lang, same page and
 * query) and Light / Dark.
 */
export function headerSitePrefsHtml(o: { lang: HeaderLang; link: ParamLink }): string {
   const other: HeaderLang = o.lang === "ar" ? "en" : "ar";
   return (
      langButtonHtml({ lang: o.lang, href: o.link("lang", other) }) +
      modeLinksHtml(o.lang, o.link)
   );
}

/**
 * Larger text on a phone (AlUmmahNow docs/design/NAV.md "Larger text"): the rows for Light / Dark and language, each
 * there exactly while its control is out of the bar. The words and order are the builders' moreRowsHtml, but
 * Light / Dark is the CMS's pair of links (modeLinksHtml). `cls` is the class of the menu's own rows.
 */
export function morePrefsHtml(o: { lang: HeaderLang; link: ParamLink; cls?: string }): string {
   const l = HEADER_LABELS[o.lang];
   const other: HeaderLang = o.lang === "ar" ? "en" : "ar";
   const cls = o.cls ? `${o.cls} ` : "";
   const mode = (to: "light" | "dark") =>
      `<a class="${cls}aun-more aun-more-mode mode-to-${to}" href="${escapeHtml(o.link("mode", to))}" data-testid="more-mode-to-${to}">` +
      `${modeIconSvg(to === "light" ? "sun" : "moon")}<span>${escapeHtml(modeToggleLabel(o.lang, to === "light"))}</span></a>`;
   return (
      mode("light") +
      mode("dark") +
      `<a class="${cls}aun-more aun-more-lang" href="${escapeHtml(o.link("lang", other))}" hreflang="${other}">` +
      `${navIcon("languages", LANG_ICON_BODY)}<span>${escapeHtml(l.switchLang)}: <span lang="${other}">${escapeHtml(l.otherLang)}</span></span></a>`
   );
}

/** The Search row of the drawer (client/shell.ts closes the drawer, then opens the header's search sheet). */
export function moreSearchHtml(lang: HeaderLang, cls: string): string {
   return `<button type="button" class="${cls} aun-more aun-more-search" data-drawer-search>${SEARCH_ICON_SVG}<span>${escapeHtml(HEADER_LABELS[lang].search)}</span></button>`;
}

/** The menu of the pages without a drawer: its button is in the bar only while something has left the bar. */
export const MORE_PANEL = "header-more";

/**
 * The whole header for the pages without a session (gate pages, status pages, passkey needed):
 * brand, badge, language, Light / Dark, and a solid Sign in on the signed-out landings.
 */
export function publicHeaderHtml(o: {
   lang: HeaderLang;
   environment: string | undefined;
   link: ParamLink;
   /** The sign-in address, on pages a signed-out visitor lands on (Signed out, Sign-in failed). */
   signInHref?: string;
}): string {
   const button = menuButtonHtml({ lang: o.lang, panel: MORE_PANEL }).replace('class="', 'class="aun-more-menu ');
   return (
      `<header class="aun-header aun-header-more cms-hd">` +
      button +
      headerBrandHtml(o.lang, o.environment) +
      `<div class="aun-header-tools">` +
      headerSitePrefsHtml(o) +
      (o.signInHref ? signInHtml({ lang: o.lang, href: o.signInHref }) : "") +
      `</div>` +
      `<div id="${MORE_PANEL}" class="aun-header-panel aun-more-menu" popover>${morePrefsHtml(o)}</div></header>`
   );
}

/**
 * What the CMS adds to the shared header CSS (NAV_CSS), on every page: the Light / Dark pair (only the link for the mode on screen shows). The bar's band, edge, blur
 * and control font are the contract's (its theme header block), the same as in every app.
 */
export const HEADER_GLUE_CSS =
   ".cms-hd a{text-underline-offset:.2em}" +
   // larger text: the public bar has no search, so in English nothing leaves it before Light / Dark does, below 19rem
   "@media(min-width:19rem){.cms-hd:not(.hd):not(:lang(ar)) .aun-more-menu{display:none!important}}" +
   // the input is as high as the pill either way; with the contract's height:100% Chrome drops its line height once there
   // is text, and cuts the marks of Arabic letters
   ".cms-hd input.aun-search-input{height:auto}" +
   // a menu taller than the phone scrolls; its rows keep the height of their words
   ".cms-hd .aun-header-panel :is(a,button){flex:none}" +
   "html.dark :is(.cms-hd,.drawer) .mode-to-dark,html:not(.dark) :is(.cms-hd,.drawer) .mode-to-light{display:none}";
