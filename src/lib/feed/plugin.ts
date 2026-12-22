/**
 * bknd plugin: every insert, update (publish, unpublish, edit, schedule, restore — CMS #7/#8, the
 * "Show on home timeline" toggle) and delete of a post marks it dirty for the home timeline build
 * (src/lib/feed/jobs.ts). markDirty never throws: the save itself is already committed.
 *
 * A save that turns the switch off also clears the post's draft state on the timeline (clearPostDraft):
 * the Timeline screen adds a post as a draft, but the switch in the post editor shows it at once.
 */
import { DatabaseEvents, type AppPlugin } from "bknd";
import type { Env } from "../../env.ts";
import { errText, log } from "../log.ts";
import { clearPostDraft } from "./admin.ts";
import { markDirty } from "./jobs.ts";
import { noteCommunityChange } from "../scholars/community.ts";

export function feedPlugin(env?: Env): AppPlugin {
   return (app) => ({
      name: "aun-feed",
      onBuilt: async () => {
         if (!env?.DB) return;
         const touch = async (event: { params: unknown }, why: string) => {
            const { entity, data } = event.params as { entity: { name: string }; data: unknown };
            if (entity.name !== "posts") return;
            const rows = Array.isArray(data) ? data : [data];
            const ids = rows.map((r) => Number((r as { id?: unknown } | null)?.id)).filter((n) => Number.isInteger(n) && n > 0);
            await markDirty(env, ids.map((id) => `p${id}`), why);
            // Scholar posts: their channel's community post follows (src/lib/scholars/community.ts).
            await noteCommunityChange(env, ids);
         };
         const isOff = (v: unknown) => v === false || v === 0 || v === "0" || v === "false";
         /** Posts whose switch the running save turns off (known before it, cleared after it is committed). */
         const leaving = new Set<number>();
         app.emgr.onEvent(
            DatabaseEvents.MutatorUpdateBefore,
            async (event) => {
               const { entity, entityId, data } = event.params as { entity: { name: string }; entityId: number | string; data: Record<string, unknown> };
               if (entity.name !== "posts" || !isOff(data.show_on_timeline)) return;
               const row = await env.DB.prepare("SELECT show_on_timeline FROM posts WHERE id = ?1").bind(Number(entityId)).first<{ show_on_timeline: unknown }>();
               if (row && !isOff(row.show_on_timeline)) leaving.add(Number(entityId));
            },
            { mode: "sync", id: "aun-feed-switch-off" },
         );
         app.emgr.onEvent(DatabaseEvents.MutatorInsertAfter, (e) => touch(e, "post created"), { mode: "sync", id: "aun-feed-insert" });
         app.emgr.onEvent(DatabaseEvents.MutatorUpdateAfter, async (e) => {
            const row = (e.params as { data: unknown }).data as { id?: unknown; show_on_timeline?: unknown } | null;
            if (row && leaving.delete(Number(row.id)) && isOff(row.show_on_timeline)) await clearPostDraft(env, Number(row.id)).catch((error) => log.error("timeline draft state not cleared", { error: errText(error) }));
            await touch(e, "post updated");
         }, { mode: "sync", id: "aun-feed-update" });
         app.emgr.onEvent(DatabaseEvents.MutatorDeleteAfter, (e) => touch(e, "post deleted"), { mode: "sync", id: "aun-feed-delete" });
      },
   });
}
