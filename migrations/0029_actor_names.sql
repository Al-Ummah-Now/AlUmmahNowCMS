-- 0029_actor_names: change logs show who by name, not email (issue #170). The actor's name, from the
-- session (resolved at sign-in: display name, else first + last; src/lib/account-name.ts), is stored
-- next to actor_email when the change is written: actor_name (English) and actor_name_ar (Arabic).
-- Rows written before this keep NULL and are shown by their email, as before (src/lib/actor-name.ts).
-- Expand-only. Never edit this file after it is merged.
alter table "content_revisions" add column "actor_name" text;
alter table "content_revisions" add column "actor_name_ar" text;
alter table "timeline_changes" add column "actor_name" text;
alter table "timeline_changes" add column "actor_name_ar" text;
alter table "trash_events" add column "actor_name" text;
alter table "trash_events" add column "actor_name_ar" text;
