import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_ICON_IDS } from "../../scripts/sync-fanous.ts";
import { tabIconLinks } from "../../src/lib/app-icons.ts";
import { NAV_FONTS_CSS } from "../../src/lib/nav-fonts.generated.ts";

const PUBLIC = resolve(import.meta.dirname, "../../public");
const file = (path: string) => readFileSync(PUBLIC + path);
const CACHE = "public, max-age=86400, stale-while-revalidate=604800";

/** The Cache-Control public/_headers gives a path. */
function cacheOf(path: string): string | undefined {
   let rule = "";
   for (const line of file("/_headers").toString().split("\n")) {
      if (line.startsWith("/")) rule = line.trim();
      const value = line.match(/^\s+Cache-Control: (.+)$/)?.[1];
      if (value && (rule.endsWith("*") ? path.startsWith(rule.slice(0, -1)) : path === rule)) return value;
   }
   return undefined;
}

/** Budgets just above today's lossless files: the owner's art is not recompressed with loss. */
const ICONS: Record<string, { magic: string; maxKb: number }> = {
   "/favicon.ico": { magic: "\0\0\x01\0", maxKb: 12 },
   "/favicon-16x16.png": { magic: "\x89PNG", maxKb: 2 },
   "/favicon-32x32.png": { magic: "\x89PNG", maxKb: 4 },
   "/favicon-48x48.png": { magic: "\x89PNG", maxKb: 8 },
   "/favicon-96x96.png": { magic: "\x89PNG", maxKb: 30 },
   "/favicon-qa.svg": { magic: "<svg", maxKb: 64 },
   "/favicon-stage.svg": { magic: "<svg", maxKb: 64 },
   "/apple-touch-icon.png": { magic: "\x89PNG", maxKb: 90 },
   "/icon-192.png": { magic: "\x89PNG", maxKb: 100 },
   "/icon-512.png": { magic: "\x89PNG", maxKb: 640 },
};

describe("icons and header fonts as static files", () => {
   it.each(Object.entries(ICONS))("%s is there, cacheable and within its size", (path, { magic, maxKb }) => {
      expect(file(path).subarray(0, 4).toString("latin1")).toBe(magic);
      expect(statSync(PUBLIC + path).size).toBeLessThanOrEqual(maxKb * 1024);
      expect(cacheOf(path)).toBe(CACHE);
   });

   it("every linked tab icon exists in every environment, and production has no SVG", () => {
      for (const env of ["production", "stage", "qa", "local"]) {
         for (const { href } of tabIconLinks(env)) expect(existsSync(PUBLIC + href), `${env} ${href}`).toBe(true);
      }
      // a browser would prefer it over the sized PNGs and blur it
      expect(existsSync(`${PUBLIC}/favicon.svg`)).toBe(false);
   });

   it("the manifest names the CMS and icons that exist", () => {
      const manifest = JSON.parse(file("/site.webmanifest").toString()) as { name: string; icons: { src: string }[] };
      expect(manifest.name).toBe("Al Ummah Now CMS");
      expect(manifest.icons.length).toBeGreaterThan(0);
      for (const { src } of manifest.icons) expect(existsSync(PUBLIC + src), src).toBe(true);
      expect(cacheOf("/site.webmanifest")).toBe(CACHE);
   });

   it("the account menu's icons and the brand logo are WebP files", () => {
      for (const path of [...NAV_ICON_IDS.map((id) => `/aun-nav/icons/${id}.webp`), "/brand/logo-64.webp"]) {
         expect(file(path).subarray(8, 12).toString(), path).toBe("WEBP");
         expect(cacheOf(path)).toBe(CACHE);
      }
   });

   it("every font the face sheet names is a file of this site", () => {
      const paths = [...NAV_FONTS_CSS.matchAll(/url\(['"]?([^'")]+)/g)].map((m) => m[1]!);
      expect(paths.length).toBeGreaterThan(0);
      for (const path of paths) {
         expect(path).toMatch(/^\/aun-nav\/fonts\/[a-z0-9-]+\.woff2$/);
         expect(file(path).subarray(0, 4).toString(), path).toBe("wOF2");
         expect(cacheOf(path)).toBe(CACHE);
      }
   });
});
