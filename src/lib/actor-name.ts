/**
 * Who made a change, by name (issue #170). Change logs (content_revisions, timeline_changes,
 * trash_events) store the actor's name next to the email when the change is written: `actor_name`
 * (English) and `actor_name_ar` (Arabic), taken from the session, which resolved them at sign-in
 * (src/routes/sso.ts, src/lib/account-name.ts, the one name rule in src/lib/display-name.ts).
 *
 * Lists show the name in the page's language, then the other language's, then the email (an
 * account without a name, or a row written before migrations/0029). Never the email as a name.
 */

/** The name fields an actor can carry (absent or null: none). */
export interface ActorNames {
   name?: string | null;
   nameAr?: string | null;
}

/** The session fields the names come from (src/types.ts AuthUser). */
interface SessionNames {
   email?: string | null;
   name_en?: string | null;
   name_ar?: string | null;
}

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+$/;

/** A name worth storing: trimmed, non-empty, and not the email (or any email address). */
export function cleanName(value: unknown, email?: string | null): string | null {
   if (typeof value !== "string") return null;
   const v = value.replace(/\s+/g, " ").trim().slice(0, 200);
   if (!v || EMAIL_LIKE.test(v)) return null;
   if (email && v.toLowerCase() === email.trim().toLowerCase()) return null;
   return v;
}

/** The signed-in user's names, ready for an Actor. */
export function sessionNames(user: SessionNames | null | undefined): { name: string | null; nameAr: string | null } {
   if (!user) return { name: null, nameAr: null };
   return { name: cleanName(user.name_en, user.email), nameAr: cleanName(user.name_ar, user.email) };
}

/** The two columns' values for an actor (bound after actor_email in every INSERT). */
export function actorNameColumns(actor: (ActorNames & { email?: string | null }) | null | undefined): [string | null, string | null] {
   if (!actor) return [null, null];
   return [cleanName(actor.name, actor.email), cleanName(actor.nameAr, actor.email)];
}

/** A logged row's who-columns, as read back. */
export interface ActorColumns {
   actor_email?: string | null;
   actor_name?: string | null;
   actor_name_ar?: string | null;
}

/** Who to show for a logged row in `lang`: the name in that language, the other one, then the email; null when none. */
export function actorLabel(row: ActorColumns, lang: string): string | null {
   const en = cleanName(row.actor_name, row.actor_email);
   const ar = cleanName(row.actor_name_ar, row.actor_email);
   const name = lang === "ar" ? ar || en : en || ar;
   if (name) return name;
   const email = typeof row.actor_email === "string" ? row.actor_email.trim() : "";
   return email || null;
}
