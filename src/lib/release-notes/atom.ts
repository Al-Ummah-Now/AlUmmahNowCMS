/**
 * Public GitHub Atom feed parser for release indexing (AUN-RELEASE-NOTES §2).
 *
 * Uses the same token-free approach as AlUmmahNow's app-release indexer: reads
 * `https://github.com/Al-Ummah-Now/<repo>/releases.atom` (and `tags.atom` on backfill),
 * filtering to real `vYYYY.MM.DD[.N]` release tags and skipping `local-stack-*` pre-releases.
 */
import { isReleaseTag, releaseUrl, repoUrl, type IndexedRepo, type ReleaseTechnicalItem } from "./types.ts";

export interface AtomReleaseEntry {
   repo: IndexedRepo;
   tag: string;
   publishedAt: string;
   title: string;
   contentHtml: string;
   releaseUrl: string;
}

const ENTITY_MAP: Record<string, string> = {
   "&amp;": "&",
   "&lt;": "<",
   "&gt;": ">",
   "&quot;": '"',
   "&#39;": "'",
   "&apos;": "'",
};

export function decodeXmlEntities(raw: string): string {
   return raw.replace(/&(amp|lt|gt|quot|apos|#39|#x[0-9a-fA-F]+|#\d+);/g, (m) => {
      if (ENTITY_MAP[m]) return ENTITY_MAP[m];
      if (m.startsWith("&#x")) {
         const code = Number.parseInt(m.slice(3, -1), 16);
         return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      if (m.startsWith("&#")) {
         const code = Number.parseInt(m.slice(2, -1), 10);
         return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return m;
   });
}

function tagText(entryXml: string, name: string): string {
   const m = entryXml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
   return m ? decodeXmlEntities(m[1].trim()) : "";
}

/** Parse `<entry>` blocks from a GitHub `releases.atom` or `tags.atom` feed. */
export function parseAtomFeed(xml: string, repo: IndexedRepo, maxEntries = 50): AtomReleaseEntry[] {
   const out: AtomReleaseEntry[] = [];
   const seen = new Set<string>();
   const tagLinkRe = new RegExp(`https://github\\.com/Al-Ummah-Now/${repo}/releases/tag/([^"<>\\s]+)`, "i");
   const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;

   for (const match of xml.matchAll(entryRe)) {
      const body = match[1];
      const linkMatch = body.match(tagLinkRe);
      if (!linkMatch) continue;
      let tag: string;
      try {
         tag = decodeURIComponent(linkMatch[1]);
      } catch {
         continue;
      }
      if (!isReleaseTag(tag) || seen.has(tag)) continue;
      seen.add(tag);

      const updated = tagText(body, "updated") || tagText(body, "published");
      const publishedAt = updated && !Number.isNaN(Date.parse(updated)) ? new Date(updated).toISOString().replace(/\.\d{3}Z$/, "Z") : new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
      const title = tagText(body, "title") || tag;
      const contentHtml = tagText(body, "content");

      out.push({
         repo,
         tag,
         publishedAt,
         title,
         contentHtml,
         releaseUrl: releaseUrl(repo, tag),
      });
      if (out.length >= maxEntries) break;
   }
   return out;
}

/** Strip HTML tags to clean plain text for backfill technical inspection. */
export function htmlToPlainText(html: string): string {
   return decodeXmlEntities(html.replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
}

/** Extract PR/issue references (`#170`, `/pull/176`) from a backfilled Atom `<content>` block. */
export function extractBackfillTechnical(repo: IndexedRepo, contentHtml: string, fallbackTitle: string): ReleaseTechnicalItem[] {
   const items: ReleaseTechnicalItem[] = [];
   const seen = new Set<number>();
   const base = repoUrl(repo);
   const plain = htmlToPlainText(contentHtml);

   // Match explicit pull/issue numbers in hrefs or text
   const prRe = new RegExp(`(?:https://github\\.com/Al-Ummah-Now/${repo}/(?:pull|issues)/|#)(\\d{1,7})\\b`, "gi");
   for (const m of (contentHtml + "\n" + plain).matchAll(prRe)) {
      const num = Number.parseInt(m[1], 10);
      if (!Number.isInteger(num) || num <= 0 || seen.has(num)) continue;
      seen.add(num);
      const snippet = plain.slice(0, 180) || fallbackTitle;
      items.push({
         pr: num,
         title: snippet,
         url: `${base}/pull/${num}`,
         area: "backfill",
      });
      if (items.length >= 30) break;
   }
   return items;
}
