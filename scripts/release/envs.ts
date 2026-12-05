/** Deployed environments of the CMS Worker (mirror of wrangler.jsonc; checked by check-wrangler-config.ts). */
export type EnvName = "production" | "stage" | "qa";

export interface EnvInfo {
   worker: string;
   /** wrangler flags selecting this env (top level = production). */
   envArgs: string[];
   url: string;
   authIssuer: string;
   clientId: string;
   d1: { name: string; id: string };
   r2: string;
   /** Image variant jobs queue (CMS-10) and its dead-letter queue. */
   variantsQueue: string;
   variantsDlq: string;
   /** www's home timeline (docs/FEED.md): the KV namespace this Worker writes, its build queue and DLQ. */
   feed: { kv: string; kvId: string; queue: string; dlq: string };
   /** AI assist jobs queue and its dead-letter queue (docs/AI_ASSIST_SPEC.md §3). */
   aiQueue: { name: string; dlq: string };
}

export const ENVS: Record<EnvName, EnvInfo> = {
   production: {
      worker: "al-ummah-now-cms",
      envArgs: ["--env="], // explicit top level (silences wrangler's "no target environment" warning)
      url: "https://cms.alummahnow.net",
      authIssuer: "https://auth.alummahnow.net",
      clientId: "d06fd65a-5b79-45bc-8bfd-a856b8502330",
      d1: { name: "al-ummah-now-cms", id: "c8cc03e3-c0b9-4ed9-be1e-0b5f975fa586" },
      r2: "al-ummah-now-cms",
      variantsQueue: "al-ummah-now-cms-variants",
      variantsDlq: "al-ummah-now-cms-variants-dlq",
      feed: { kv: "al-ummah-now-www-feed", kvId: "b673af6c02b542d0b2e0fa1b1bca9b7c", queue: "al-ummah-now-cms-feed", dlq: "al-ummah-now-cms-feed-dlq" },
      aiQueue: { name: "al-ummah-now-cms-ai", dlq: "al-ummah-now-cms-ai-dlq" },
   },
   stage: {
      worker: "al-ummah-now-cms-stage",
      envArgs: ["--env", "stage"],
      url: "https://cms.stage.alummahnow.net",
      authIssuer: "https://auth.stage.alummahnow.net",
      clientId: "d06fd65a-5b79-45bc-8bfd-a856b8502330",
      d1: { name: "al-ummah-now-cms-stage", id: "4c2141e3-f935-45b0-827a-9eec222ed058" },
      r2: "al-ummah-now-cms-stage",
      variantsQueue: "al-ummah-now-cms-variants-stage",
      variantsDlq: "al-ummah-now-cms-variants-dlq-stage",
      feed: { kv: "al-ummah-now-www-feed-stage", kvId: "46b0a44323294087aac39954b3e36b47", queue: "al-ummah-now-cms-feed-stage", dlq: "al-ummah-now-cms-feed-dlq-stage" },
      aiQueue: { name: "al-ummah-now-cms-ai-stage", dlq: "al-ummah-now-cms-ai-dlq-stage" },
   },
   qa: {
      worker: "al-ummah-now-cms-qa",
      envArgs: ["--env", "qa"],
      url: "https://cms.qa.alummahnow.net",
      authIssuer: "https://auth.qa.alummahnow.net",
      clientId: "0e613f49-674b-490a-93e5-97a35d586da1",
      d1: { name: "al-ummah-now-cms-qa", id: "d205254a-e601-4b21-bfaa-e2d8188d3d38" },
      r2: "al-ummah-now-cms-qa",
      variantsQueue: "al-ummah-now-cms-variants-qa",
      variantsDlq: "al-ummah-now-cms-variants-dlq-qa",
      feed: { kv: "al-ummah-now-www-feed-qa", kvId: "2b41c86724294b48b754f339515c1f14", queue: "al-ummah-now-cms-feed-qa", dlq: "al-ummah-now-cms-feed-dlq-qa" },
      aiQueue: { name: "al-ummah-now-cms-ai-qa", dlq: "al-ummah-now-cms-ai-dlq-qa" },
   },
};

export function parseEnv(argv: string[], allowed: EnvName[] = ["production", "stage", "qa"]): EnvName {
   const i = argv.indexOf("--env");
   const env = i >= 0 ? argv[i + 1] : undefined;
   if (!env || !allowed.includes(env as EnvName)) throw new Error(`--env ${allowed.join("|")} is required`);
   return env as EnvName;
}
