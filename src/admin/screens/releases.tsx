/** @jsxImportSource hono/jsx */
/**
 * Release notes screen (`/releases`, AUN-RELEASE-NOTES §2–§4).
 *
 * Shows indexed releases for Site (`www`, from AlUmmahNowUI + www-facing AlUmmahNowCMS changes)
 * and CMS (`cms`, from AlUmmahNowCMS), newest first, with product filter tabs, search,
 * deep-linking (`#v2026.12.12`), plain-language summaries & highlights in the active language,
 * LTR-isolated technical details, admin summary editing (both languages, audited), and an
 * admin-only indexer jobs & logs panel with Retry.
 */
import { formatNumber } from "../../lib/format.ts";
import { pluralTemplates } from "../../lib/format.ts";
import { classifyIndexError, defaultProductForRepo, type ReleaseIndexJob, type ReleaseNoteRecord, type ReleaseProduct } from "../../lib/release-notes/types.ts";
import { Icon } from "../ui/icons.tsx";
import { Empty, isAdmin, PageHead, type View } from "../ui/layout.tsx";
import { I18nScript, LocalTime } from "../ui/parts.tsx";

export interface ReleasesScreenData {
   items: ReleaseNoteRecord[];
   counts: { all: number; www: number; cms: number };
   product: ReleaseProduct | "all";
   q: string;
   previousLastSeenAt: string | null;
   dead: { items: ReleaseIndexJob[]; total: number };
   jobs: ReleaseIndexJob[];
}

function productHref(product: ReleaseProduct | "all", q: string): string {
   const sp = new URLSearchParams();
   if (product !== "all") sp.set("product", product);
   if (q) sp.set("q", q);
   const s = sp.toString();
   return s ? `/releases?${s}` : "/releases";
}

function statusLabel(v: View, status: ReleaseNoteRecord["status"]): string {
   const r = v.t.releases;
   if (status === "rolled-back") return r.statusRolledBack;
   if (status === "superseded") return r.statusSuperseded;
   return r.statusLive;
}

function productLabel(v: View, product: ReleaseProduct): string {
   return product === "www" ? v.t.releases.productWww : v.t.releases.productCms;
}

function jobReason(v: View, rawError: string | null): string {
   const code = classifyIndexError(rawError);
   return v.t.releases.errorReasons[code] ?? v.t.releases.errorReasons.unknown;
}

/** Failed/dead release-index jobs banner (used on both Overview and /releases). */
export function ReleasesFailureBanner(props: { v: View; dead: { items: ReleaseIndexJob[]; total: number }; onOverview?: boolean }) {
   const { v, dead } = props;
   if (!isAdmin(v) || dead.total === 0) return null;
   const r = v.t.releases;
   const lang = v.prefs.lang;
   return (
      <section class="notice bad" role="alert" aria-labelledby="rn-flag-h" style="margin-block-end:20px;display:grid;gap:10px" data-releases-flag>
         <div style="display:flex;gap:10px;align-items:flex-start">
            <Icon name="alert" />
            <div style="flex:1;min-width:0">
               <h2 id="rn-flag-h" style="margin:0;font-size:16px">
                  {r.flagTitle(dead.total)}
               </h2>
               <p style="margin:4px 0 0">{r.flagBody}</p>
               <ul class="rn-fail-list">
                  {dead.items.slice(0, 5).map((j) => (
                     <li class="rn-fail-item">
                        <div class="rn-fail-head">
                           <span class="rn-prod">{productLabel(v, defaultProductForRepo(j.repo))}</span>
                           {j.tag === "__feed__" ? (
                              <span class="badge draft">{r.jobFeed}</span>
                           ) : (
                              <span class="rn-tag rn-tag--sm" dir="ltr">
                                 {j.tag}
                              </span>
                           )}
                        </div>
                        <p class="rn-fail-reason">{jobReason(v, j.last_error)}</p>
                        <div class="rn-fail-meta muted">
                           <span>
                              {r.jobAttempts}: {formatNumber(j.attempts, lang)}/{formatNumber(j.max_attempts, lang)}
                           </span>
                           <span>{r.retryManual}</span>
                        </div>
                     </li>
                  ))}
               </ul>
            </div>
         </div>
         <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn sm" data-releases-retry>
               <Icon name="refresh" size={16} /> {r.retryAll}
            </button>
            {props.onOverview ? (
               <a class="btn ghost sm" href="/releases">
                  {r.openReleases}
               </a>
            ) : null}
         </div>
      </section>
   );
}

function ReleaseCard(props: { v: View; item: ReleaseNoteRecord; anchorId: string; isNew: boolean }) {
   const { v, item, anchorId, isNew } = props;
   const r = v.t.releases;
   const lang = v.prefs.lang;
   const summary = lang === "ar" ? item.summary_ar : item.summary_en;
   const missing = item.summary_missing || !summary.trim();
   const admin = isAdmin(v);

   return (
      <li class="card rn-card" id={anchorId} data-tag={item.tag} data-release-id={String(item.id)} data-product={item.product}>
         <div class="rn-head">
            <div class="rn-title-row">
               <a class="rn-tag" href={`#${encodeURIComponent(item.tag)}`} aria-label={r.permalink.replace("{tag}", item.tag)}>
                  <Icon name="tag" size={14} />
                  <span>{item.tag}</span>
               </a>
               <span class="rn-prod">
                  {productLabel(v, item.product)}
               </span>
               <span class={`rn-status ${item.status}`} data-status={item.status}>
                  {statusLabel(v, item.status)}
               </span>
               {isNew ? <span class="rn-new">{r.newBadge}</span> : null}
            </div>
            <div class="rn-meta-end">
               <LocalTime iso={item.published_at} lang={lang} />
            </div>
         </div>

         {item.status === "rolled-back" ? (
            <div class="notice bad rn-callout" role="note">
               <div class="rn-callout-main">
                  <Icon name="alert" size={18} />
                  <div class="rn-callout-body">
                     <strong>{r.rollbackNotice}</strong>
                     {item.rollback_reason ? (
                        <div class="rn-rollback-reason">
                           <span class="rn-rollback-label">{r.rollbackReason}</span>
                           <span class="rn-ltr-line" dir="ltr" lang="en">
                              {item.rollback_reason}
                           </span>
                        </div>
                     ) : null}
                  </div>
               </div>
               {item.rollback_url ? (
                  <a class="btn ghost sm rn-callout-action" href={item.rollback_url} target="_blank" rel="noopener noreferrer">
                     {r.rollbackRun} <Icon name="external" size={14} class="flip" />
                  </a>
               ) : null}
            </div>
         ) : null}

         {missing ? (
            <div class="notice rn-callout" role="note" data-summary-missing>
               <div class="rn-callout-main">
                  <Icon name="info" size={18} />
                  <div class="rn-callout-body">
                     <strong>{r.summaryMissing}</strong>
                     <p style="margin:4px 0 0" class="muted">
                        {r.summaryMissingHelp}
                     </p>
                  </div>
               </div>
               {admin ? (
                  <button
                     type="button"
                     class="btn sm rn-callout-action"
                     data-rn-edit={String(item.id)}
                     data-rn-payload={JSON.stringify({
                        id: item.id,
                        tag: item.tag,
                        product: item.product,
                        summary_en: item.summary_en,
                        summary_ar: item.summary_ar,
                        highlights: item.highlights,
                     })}
                  >
                     <Icon name="pen" size={16} /> {r.addSummary}
                  </button>
               ) : null}
            </div>
         ) : (
            <>
               <p class="rn-summary">{summary}</p>
               {item.highlights.length ? (
                  <ul class="rn-highlights">
                     {item.highlights.map((h) => (
                        <li class="rn-hl">
                           <span class={`rn-kind ${h.kind}`}>{r.highlightKinds[h.kind] ?? h.kind}</span>
                           <span>{(lang === "ar" ? h.ar : h.en) || h.en || h.ar}</span>
                        </li>
                     ))}
                  </ul>
               ) : null}
            </>
         )}

         <div class="rn-foot">
            <div>
               {item.edited_at ? (
                  <span>
                     {r.editedBy.replace("{who}", item.edited_by_name || item.edited_by_email || "—")}{" "}
                     <LocalTime iso={item.edited_at} lang={lang} />
                  </span>
               ) : null}
            </div>
            {admin && !missing ? (
               <button
                  type="button"
                  class="btn ghost sm"
                  data-rn-edit={String(item.id)}
                  data-rn-payload={JSON.stringify({
                     id: item.id,
                     tag: item.tag,
                     product: item.product,
                     summary_en: item.summary_en,
                     summary_ar: item.summary_ar,
                     highlights: item.highlights,
                  })}
               >
                  <Icon name="pen" size={16} /> {r.editSummary}
               </button>
            ) : null}
         </div>

         <details class="rn-tech-details" data-rn-tech>
            <summary>
               <Icon name="chevronDown" size={16} />
               <span>{r.technicalDetails}</span>
            </summary>
            <div class="rn-tech" dir="ltr" lang="en">
               <div class="rn-tech-links">
                  {item.compare_url ? (
                     <a href={item.compare_url} target="_blank" rel="noopener noreferrer">
                        Compare changes
                     </a>
                  ) : null}
                  {item.release_url ? (
                     <a href={item.release_url} target="_blank" rel="noopener noreferrer">
                        GitHub release ({item.repo} {item.tag})
                     </a>
                  ) : null}
                  {item.rollback_url ? (
                     <a href={item.rollback_url} target="_blank" rel="noopener noreferrer">
                        Rollback run
                     </a>
                  ) : null}
               </div>

               {item.technical.length ? (
                  <div>
                     <strong>Pull requests ({item.technical.length})</strong>
                     <ul>
                        {item.technical.map((t) => (
                           <li>
                              <a href={t.url} target="_blank" rel="noopener noreferrer">
                                 #{t.pr}
                              </a>{" "}
                              {t.title}
                              {t.area ? <span class="rn-area">{t.area}</span> : null}
                           </li>
                        ))}
                     </ul>
                  </div>
               ) : (
                  <p class="muted" style="margin:0">
                     No pull requests listed for this release.
                  </p>
               )}

               {item.migrations.length ? (
                  <div>
                     <strong>Migrations</strong>
                     <ul>
                        {item.migrations.map((m) => (
                           <li>
                              <code>{m}</code>
                           </li>
                        ))}
                     </ul>
                  </div>
               ) : null}

               {item.deployed.length ? (
                  <div>
                     <strong>Deployed</strong>
                     <ul>
                        {item.deployed.map((d) => (
                           <li>
                              <code>{d.worker}</code>
                              {d.version ? <> — <code>{d.version}</code></> : null}
                           </li>
                        ))}
                     </ul>
                  </div>
               ) : null}
            </div>
         </details>
      </li>
   );
}

function JobsPanel(props: { v: View; jobs: ReleaseIndexJob[]; openByDefault: boolean }) {
   const { v, jobs } = props;
   if (!isAdmin(v)) return null;
   const r = v.t.releases;
   const lang = v.prefs.lang;
   return (
      <details class="card rn-jobs" open={props.openByDefault || undefined} data-rn-jobs>
         <summary>
            <Icon name="clock" size={18} />
            <span>{r.jobsTitle}</span>
            <span class="badge draft">{formatNumber(jobs.length, lang)}</span>
         </summary>
         {jobs.length ? (
            <ul class="rn-job-list">
               {jobs.map((j) => (
                  <li class="rn-job" data-job-id={j.id} data-job-status={j.status}>
                     <div class="rn-job-head">
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
                           <span class="rn-prod">{productLabel(v, defaultProductForRepo(j.repo))}</span>
                           {j.tag === "__feed__" ? (
                              <span class="badge draft">{r.jobFeed}</span>
                           ) : (
                              <span class="rn-tag rn-tag--sm" dir="ltr">
                                 {j.tag}
                              </span>
                           )}
                           <span class="badge draft">{r.jobKind[j.kind] ?? j.kind}</span>
                           <span class={`rn-status ${j.status === "done" ? "live" : j.status === "dead" ? "rolled-back" : "superseded"}`}>
                              {r.jobStatus[j.status] ?? j.status}
                           </span>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:13px" class="muted">
                           <span>
                              {r.jobAttempts}: {formatNumber(j.attempts, lang)}/{formatNumber(j.max_attempts, lang)}
                           </span>
                           <LocalTime iso={j.updated_at} lang={lang} />
                           {j.status === "dead" && !j.resolved_at ? (
                              <button type="button" class="btn sm" data-releases-retry={j.id}>
                                 <Icon name="refresh" size={14} /> {r.retryOne}
                              </button>
                           ) : null}
                        </div>
                     </div>
                     {j.last_error ? (
                        <div class="rn-job-err">
                           <p class="rn-job-err-reason">{jobReason(v, j.last_error)}</p>
                           {j.status === "dead" ? (
                              <p class="rn-job-err-meta muted">{r.retryManual}</p>
                           ) : j.status === "retrying" ? (
                              <p class="rn-job-err-meta muted">
                                 {j.next_attempt_at ? (
                                    <>
                                       {r.retryAutoAt} <LocalTime iso={j.next_attempt_at} lang={lang} />
                                    </>
                                 ) : (
                                    r.retryAutoSoon
                                 )}
                              </p>
                           ) : null}
                        </div>
                     ) : null}
                     {j.logs.length || j.last_error ? (
                        <details>
                           <summary style="cursor:pointer;font-size:13px;font-weight:600" class="muted">
                              {r.jobLogs} ({formatNumber(j.logs.length, lang)})
                           </summary>
                           <div class="rn-job-logs" dir="ltr" lang="en">
                              <div class="muted">
                                 Repository: {j.repo} | Tag: {j.tag}
                              </div>
                              {j.last_error ? (
                                 <div style="color:var(--fanous-c-form-error)">
                                    <strong>ERROR</strong> {j.last_error}
                                 </div>
                              ) : null}
                              {j.logs.map((entry) => (
                                 <div>
                                    <span class="muted">[{entry.at}]</span> <strong>{entry.level.toUpperCase()}</strong> {entry.msg}
                                 </div>
                              ))}
                           </div>
                        </details>
                     ) : null}
                  </li>
               ))}
            </ul>
         ) : (
            <p class="muted" style="margin:12px 0 0">
               {r.jobsEmpty}
            </p>
         )}
      </details>
   );
}

function EditSummaryDialog(props: { v: View }) {
   const { v } = props;
   if (!isAdmin(v)) return null;
   const r = v.t.releases;
   return (
      <dialog class="dlg" id="rn-edit-dlg" aria-labelledby="rn-edit-h">
         <form method="dialog" data-rn-edit-form novalidate>
            <div class="dlg-h">
               <h2 id="rn-edit-h">{r.editTitle}</h2>
               <button class="btn ghost sm icon-only" value="cancel" type="submit" aria-label={r.close}>
                  <Icon name="x" size={18} />
               </button>
            </div>
            <div class="dlg-b stack" style="gap:14px">
               <p class="help" style="margin:0">
                  {r.editIntro}
               </p>
               <p class="err" data-rn-edit-err hidden role="alert" />
               <input type="hidden" name="id" />
               <div class="field">
                  <label for="rn-sum-en">{r.summaryEn}</label>
                  <textarea id="rn-sum-en" name="summary_en" class="textarea" rows={3} maxlength={1500} dir="ltr" lang="en" required />
               </div>
               <div class="field">
                  <label for="rn-sum-ar">{r.summaryAr}</label>
                  <textarea id="rn-sum-ar" name="summary_ar" class="textarea" rows={3} maxlength={1500} dir="rtl" lang="ar" required />
               </div>
               <div class="stack" style="gap:8px">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                     <strong style="font-size:14px">{r.highlightsLabel}</strong>
                     <button type="button" class="btn sm ghost" data-rn-add-hl>
                        <Icon name="plus" size={16} /> {r.addHighlight}
                     </button>
                  </div>
                  <div class="stack" style="gap:8px" data-rn-hl-list />
               </div>
            </div>
            <div class="dlg-f">
               <button class="btn" value="cancel" type="submit">
                  {r.cancel}
               </button>
               <button class="btn primary" type="button" data-rn-edit-save>
                  <Icon name="check" size={18} /> {r.saveSummary}
               </button>
            </div>
         </form>
      </dialog>
   );
}

export function releasesScreen(v: View, data: ReleasesScreenData) {
   const r = v.t.releases;
   const lang = v.prefs.lang;
   const admin = isAdmin(v);
   const seenTags = new Set<string>();

   const clientStrings = {
      checking: r.checking,
      checked: r.checked,
      backfilling: r.backfilling,
      backfilled: r.backfilled,
      retrying: r.retrying,
      retried: pluralTemplates(r.retried, lang),
      savedSummary: r.savedSummary,
      bothLanguagesRequired: r.bothLanguagesRequired,
      arabicRulesError: r.arabicRulesError,
      highlightEn: r.highlightEn,
      highlightAr: r.highlightAr,
      highlightKind: r.highlightKind,
      removeHighlight: r.removeHighlight,
      highlightKinds: r.highlightKinds,
      failed: v.t.common.failed,
   };

   const tabs: { key: ReleaseProduct | "all"; label: string; count: number }[] = [
      { key: "all", label: r.all, count: data.counts.all },
      { key: "www", label: r.productWww, count: data.counts.www },
      { key: "cms", label: r.productCms, count: data.counts.cms },
   ];

   return (
      <>
         <I18nScript nonce={v.nonce} strings={clientStrings} id="i18n-releases" />
         <PageHead title={r.title} intro={r.intro}>
            {admin ? (
               <>
                  <button type="button" class="btn primary sm" data-releases-check>
                     <Icon name="refresh" size={16} /> {r.checkNow}
                  </button>
                  <button type="button" class="btn sm" data-releases-backfill>
                     <Icon name="clock" size={16} /> {r.backfill}
                  </button>
               </>
            ) : null}
            <a class="btn ghost sm" href="/site">
               <Icon name="globe" size={16} /> {r.siteSettingsLink}
            </a>
         </PageHead>

         <ReleasesFailureBanner v={v} dead={data.dead} />

         <div class="rn-toolbar">
            <div class="seg" role="tablist" aria-label={r.title}>
               {tabs.map((tab) => (
                  <a
                     role="tab"
                     href={productHref(tab.key, data.q)}
                     aria-selected={data.product === tab.key ? "true" : "false"}
                     aria-current={data.product === tab.key ? "true" : undefined}
                     data-rn-tab={tab.key}
                  >
                     {tab.label} ({formatNumber(tab.count, lang)})
                  </a>
               ))}
            </div>

            <form class="rn-search" method="get" action="/releases" role="search">
               {data.product !== "all" ? <input type="hidden" name="product" value={data.product} /> : null}
               <label class="vh" for="rn-q">
                  {r.searchPlaceholder}
               </label>
               <input
                  id="rn-q"
                  class="input"
                  type="search"
                  name="q"
                  value={data.q}
                  maxlength={120}
                  placeholder={r.searchPlaceholder}
                  data-rn-search
               />
               <button type="submit" class="btn sm">
                  {r.searchButton}
               </button>
               {data.q ? (
                  <a class="btn ghost sm" href={productHref(data.product, "")}>
                     {r.clearSearch}
                  </a>
               ) : null}
            </form>
         </div>

         <p class="help" data-rn-status role="status" aria-live="polite" style="margin:0 0 12px" />

         {data.items.length ? (
            <ol class="rn-list" data-rn-list>
               {data.items.map((item) => {
                  const firstForTag = !seenTags.has(item.tag);
                  seenTags.add(item.tag);
                  const anchorId = firstForTag ? item.tag : `${item.repo}-${item.tag}-${item.product}`;
                  const isNew = Boolean(data.previousLastSeenAt && item.indexed_at > data.previousLastSeenAt);
                  return <ReleaseCard v={v} item={item} anchorId={anchorId} isNew={isNew} />;
               })}
            </ol>
         ) : (
            <Empty
               icon="rocket"
               title={data.q || data.product !== "all" ? r.emptySearchTitle : r.emptyTitle}
               body={data.q || data.product !== "all" ? r.emptySearchBody : r.emptyBody}
            >
               {admin && !data.q && data.product === "all" ? (
                  <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:12px">
                     <button type="button" class="btn primary sm" data-releases-check>
                        <Icon name="refresh" size={16} /> {r.checkNow}
                     </button>
                     <button type="button" class="btn sm" data-releases-backfill>
                        <Icon name="clock" size={16} /> {r.backfill}
                     </button>
                  </div>
               ) : null}
            </Empty>
         )}

         <JobsPanel v={v} jobs={data.jobs} openByDefault={data.dead.total > 0} />
         <EditSummaryDialog v={v} />
      </>
   );
}
