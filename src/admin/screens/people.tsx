/** @jsxImportSource hono/jsx */
/** People (admins): bknd's users table, a cache of SSO identities. Roles live in auth. */
import type { Data } from "../data.ts";
import { Empty, PageHead, type View } from "../ui/layout.tsx";
import { Icon } from "../ui/icons.tsx";

export const PEOPLE_PAGE_SIZE = 50;

export async function peopleScreen(v: View, data: Data, q: string, page: number) {
   const { t } = v;
   const text = q.replace(/\*/g, "").trim(); // bknd's $like wildcard
   const users = await data.list<{ id: number; email: string; role: string }>("users", {
      limit: PEOPLE_PAGE_SIZE,
      offset: (page - 1) * PEOPLE_PAGE_SIZE,
      sort: "email",
      select: ["id", "email", "role"],
      ...(text ? { where: { email: { $like: `*${text}*` } } } : {}),
   });
   const pages = Math.max(1, Math.ceil(users.total / PEOPLE_PAGE_SIZE));
   const href = (p: number) => `/people?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
   const authAdmin = v.adminWebUrl.replace("://admin.", "://admin.auth.");
   return (
      <>
         <PageHead title={t.people.title} intro={t.people.intro}>
            <a class="btn" href={`${authAdmin}/`}>
               <Icon name="external" size={18} class="flip" /> {t.people.manage}
            </a>
         </PageHead>
         <form class="toolbar" method="get" action="/people" role="search">
            <div class="search">
               <label class="vh" for="people-q">
                  {t.people.search}
               </label>
               <input id="people-q" name="q" type="search" value={q} placeholder={t.people.search} maxlength={100} />
               <button type="submit" aria-label={t.common.search}>
                  <Icon name="search" />
               </button>
            </div>
            {q ? (
               <a class="btn ghost sm" href="/people">
                  {t.common.clear}
               </a>
            ) : null}
         </form>
         <p class="muted" role="status" style="margin:0 0 12px;font-size:14px">
            {t.common.results(users.total)}
         </p>
         {users.data.length ? (
            <ul class="list" aria-label={t.people.title}>
               {users.data.map((u) => (
                  <li class="li" style="grid-template-columns:auto minmax(0,1fr) auto">
                     <span class="avatar" aria-hidden="true">{(u.email[0] ?? "?").toUpperCase()}</span>
                     <div class="li-body">
                        <div class="li-title" dir="ltr" style="text-align:start;white-space:normal;overflow-wrap:anywhere">{u.email}</div>
                     </div>
                     <span class={`badge ${u.role === "admin" ? "published" : "draft"}`}>{u.role === "admin" ? t.header.roleAdmin : t.header.roleEditor}</span>
                  </li>
               ))}
            </ul>
         ) : (
            <Empty icon="users" title={q || page > 1 ? t.common.emptySearch : t.people.empty} />
         )}
         {pages > 1 ? (
            <nav class="pager" aria-label={t.common.page(page, pages)}>
               {page > 1 ? (
                  <a class="btn sm" href={href(Math.min(page - 1, pages))} rel="prev">
                     <Icon name="chevronStart" size={16} class="flip" /> {t.common.prev}
                  </a>
               ) : (
                  <span />
               )}
               <span class="muted">{t.common.page(page, pages)}</span>
               {page < pages ? (
                  <a class="btn sm" href={href(page + 1)} rel="next">
                     {t.common.next} <Icon name="chevronEnd" size={16} class="flip" />
                  </a>
               ) : (
                  <span />
               )}
            </nav>
         ) : null}
      </>
   );
}
