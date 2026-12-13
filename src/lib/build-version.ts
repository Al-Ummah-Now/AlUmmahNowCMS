/**
 * Build version for the CMS Worker (AUN-RELEASE-NOTES §5).
 *
 * Injected at build time via wrangler `--define __APP_VERSION__:'"v2026.12.12"'` (release tag on
 * production/stage tag releases, short commit SHA on QA/stage-only runs). Falls back to
 * `env.APP_VERSION` (tests), Cloudflare's `CF_VERSION_METADATA.id` (deployed), or `"dev"` locally.
 */
declare const __APP_VERSION__: string | undefined;

export function buildVersion(env?: { APP_VERSION?: string; CF_VERSION_METADATA?: { id?: string } }): string {
   const override = env?.APP_VERSION?.trim();
   if (override) return override;
   const defined = typeof __APP_VERSION__ === "string" && __APP_VERSION__.trim() && __APP_VERSION__ !== "dev" ? __APP_VERSION__.trim() : "";
   if (defined) return defined;
   const cfId = env?.CF_VERSION_METADATA?.id?.trim();
   if (cfId) return cfId;
   return "dev";
}
