/**
 * Release notes screen + Overview failure flag client behaviour (AUN-RELEASE-NOTES §2–§3).
 */
import { $, $$, api, strings, toast } from "./dom.ts";
import { pickPlural, type PluralForms } from "../../lib/format.ts";

interface ReleasesStrings {
   checking?: string;
   checked?: string;
   backfilling?: string;
   backfilled?: string;
   retrying?: string;
   retried?: PluralForms;
   savedSummary?: string;
   bothLanguagesRequired?: string;
   arabicRulesError?: string;
   highlightEn?: string;
   highlightAr?: string;
   highlightKind?: string;
   removeHighlight?: string;
   highlightKinds?: Record<string, string>;
   failed?: string;
}

interface HighlightInput {
   en: string;
   ar: string;
   kind: string;
}

interface EditPayload {
   id: number;
   tag: string;
   product: string;
   summary_en: string;
   summary_ar: string;
   highlights: HighlightInput[];
}

function getStrings(): ReleasesStrings {
   const s = strings<ReleasesStrings>("i18n-releases");
   if (Object.keys(s).length) return s;
   return strings<ReleasesStrings>("i18n-shell");
}

function highlightCardFromHash(): void {
   const hash = decodeURIComponent(location.hash.replace(/^#/, "")).trim();
   if (!hash) return;
   const target = document.getElementById(hash) ?? document.querySelector<HTMLElement>(`[data-tag="${CSS.escape(hash)}"]`);
   if (!target) return;
   target.classList.add("rn-target");
   target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}

function buildHighlightRow(T: ReleasesStrings, item: HighlightInput): HTMLElement {
   const row = document.createElement("div");
   row.className = "rn-hl-edit-row";
   row.dataset.rnHlRow = "1";

   const sel = document.createElement("select");
   sel.className = "select";
   sel.setAttribute("aria-label", T.highlightKind ?? "Type");
   for (const k of ["new", "improved", "fixed", "security"]) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = T.highlightKinds?.[k] ?? k;
      if (item.kind === k) opt.selected = true;
      sel.append(opt);
   }

   const en = document.createElement("input");
   en.type = "text";
   en.className = "input";
   en.dir = "ltr";
   en.lang = "en";
   en.maxLength = 400;
   en.placeholder = T.highlightEn ?? "English";
   en.value = item.en;

   const ar = document.createElement("input");
   ar.type = "text";
   ar.className = "input";
   ar.dir = "rtl";
   ar.lang = "ar";
   ar.maxLength = 400;
   ar.placeholder = T.highlightAr ?? "Arabic";
   ar.value = item.ar;

   const rm = document.createElement("button");
   rm.type = "button";
   rm.className = "btn ghost sm";
   rm.setAttribute("aria-label", T.removeHighlight ?? "Remove");
   rm.textContent = "×";
   rm.addEventListener("click", () => row.remove());

   row.append(sel, en, ar, rm);
   return row;
}

export function initReleases(): void {
   const lang = document.documentElement.lang || "en";
   const T = getStrings();
   const statusEl = $("[data-rn-status]");

   // Deep-link hash highlighting (#v2026.12.12)
   highlightCardFromHash();
   addEventListener("hashchange", highlightCardFromHash);

   // Check now
   for (const btn of $$<HTMLButtonElement>("[data-releases-check]")) {
      btn.addEventListener("click", async () => {
         btn.disabled = true;
         btn.setAttribute("aria-busy", "true");
         if (statusEl) statusEl.textContent = T.checking ?? "";
         try {
            await api("POST", "/admin/api/releases/check");
            toast(T.checked ?? "");
            location.reload();
         } catch {
            toast(T.failed ?? "", "bad");
            btn.disabled = false;
            btn.removeAttribute("aria-busy");
            if (statusEl) statusEl.textContent = "";
         }
      });
   }

   // Backfill older releases
   for (const btn of $$<HTMLButtonElement>("[data-releases-backfill]")) {
      btn.addEventListener("click", async () => {
         btn.disabled = true;
         btn.setAttribute("aria-busy", "true");
         if (statusEl) statusEl.textContent = T.backfilling ?? "";
         try {
            await api("POST", "/admin/api/releases/backfill");
            toast(T.backfilled ?? "");
            location.reload();
         } catch {
            toast(T.failed ?? "", "bad");
            btn.disabled = false;
            btn.removeAttribute("aria-busy");
            if (statusEl) statusEl.textContent = "";
         }
      });
   }

   // Retry dead jobs (both Overview flag and /releases page)
   for (const btn of $$<HTMLButtonElement>("[data-releases-retry]")) {
      btn.addEventListener("click", async () => {
         btn.disabled = true;
         btn.setAttribute("aria-busy", "true");
         const jobId = btn.dataset.releasesRetry || undefined;
         try {
            const res = await api<{ data: { requeued: number } }>("POST", "/admin/api/releases/retry", jobId ? { jobId } : {});
            const msg = T.retried ? pickPlural(T.retried, res.data.requeued, lang) : T.checked ?? "";
            toast(msg);
            if (location.pathname === "/releases") {
               location.reload();
            } else {
               btn.closest("[data-releases-flag]")?.remove();
            }
         } catch {
            toast(T.failed ?? "", "bad");
            btn.disabled = false;
            btn.removeAttribute("aria-busy");
         }
      });
   }

   // Edit summary dialog (admins only)
   const dlg = $<HTMLDialogElement>("#rn-edit-dlg");
   if (!dlg) return;
   const form = $<HTMLFormElement>("[data-rn-edit-form]", dlg);
   const errEl = $("[data-rn-edit-err]", dlg);
   const hlList = $("[data-rn-hl-list]", dlg);
   const addHlBtn = $<HTMLButtonElement>("[data-rn-add-hl]", dlg);
   const saveBtn = $<HTMLButtonElement>("[data-rn-edit-save]", dlg);
   const idInput = $<HTMLInputElement>('input[name="id"]', dlg);
   const sumEn = $<HTMLTextAreaElement>('textarea[name="summary_en"]', dlg);
   const sumAr = $<HTMLTextAreaElement>('textarea[name="summary_ar"]', dlg);

   const showErr = (msg: string) => {
      if (!errEl) return;
      errEl.textContent = msg;
      errEl.hidden = !msg;
   };

   addHlBtn?.addEventListener("click", () => {
      hlList?.append(buildHighlightRow(T, { en: "", ar: "", kind: "improved" }));
   });

   for (const btn of $$<HTMLButtonElement>("[data-rn-edit]")) {
      btn.addEventListener("click", () => {
         let payload: EditPayload;
         try {
            payload = JSON.parse(btn.dataset.rnPayload ?? "{}") as EditPayload;
         } catch {
            return;
         }
         if (idInput) idInput.value = String(payload.id);
         if (sumEn) sumEn.value = payload.summary_en ?? "";
         if (sumAr) sumAr.value = payload.summary_ar ?? "";
         if (hlList) {
            hlList.replaceChildren();
            for (const h of payload.highlights ?? []) hlList.append(buildHighlightRow(T, h));
         }
         showErr("");
         dlg.showModal();
         sumEn?.focus();
      });
   }

   saveBtn?.addEventListener("click", async () => {
      if (!form || !idInput || !sumEn || !sumAr) return;
      const highlights: HighlightInput[] = [];
      for (const row of $$<HTMLElement>("[data-rn-hl-Row], [data-rn-hl-row]", dlg)) {
         const sel = row.querySelector("select");
         const inputs = row.querySelectorAll<HTMLInputElement>("input");
         const en = inputs[0]?.value.trim() ?? "";
         const ar = inputs[1]?.value.trim() ?? "";
         if (!en && !ar) continue;
         highlights.push({ kind: sel?.value || "improved", en, ar });
      }
      saveBtn.disabled = true;
      showErr("");
      try {
         await api("PATCH", `/admin/api/releases/${encodeURIComponent(idInput.value)}`, {
            summary_en: sumEn.value.trim(),
            summary_ar: sumAr.value.trim(),
            highlights,
         });
         dlg.close();
         toast(T.savedSummary ?? "");
         location.reload();
      } catch (err) {
         const body = (err as { body?: { error?: string; message?: string } })?.body;
         if (body?.error === "both_languages_required") showErr(T.bothLanguagesRequired ?? body.message ?? "");
         else if (body?.error === "arabic_rules") showErr(T.arabicRulesError ?? body.message ?? "");
         else showErr(body?.message ?? T.failed ?? "");
      } finally {
         saveBtn.disabled = false;
      }
   });
}
