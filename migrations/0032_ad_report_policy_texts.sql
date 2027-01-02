-- 0032_ad_report_policy_texts: the Privacy Policy and the Terms of Service say how to report an ad ("Report this
-- ad" in the ad's own menu) and what such a report keeps, and no longer name ads for our own other apps.
-- The same texts are the built-in pages of www (AlUmmahNowUI apps/www/src/content/fallback).
-- Never edit this file after it is merged; add a new migration instead.
--
-- All or nothing per page and language, as 0031: a row changes only when EVERY old sentence below is still in it
-- word for word, in the body and (when it has blocks) in the blocks. Every changed row is first copied to
-- pages_backup_0032: no row there, nothing was changed. From outside: GET /api/public/v1/pages/<slug>?locale=<l>
-- shows "January 2, 2027" / «٢ يناير ٢٠٢٧» when it was changed.
-- migration-guard: allow-data-rewrite pages
create table if not exists "pages_backup_0032" as select * from "pages" where 0;

-- privacy, en
insert into "pages_backup_0032"
  select * from "pages"
  where "slug" = 'privacy' and "locale" = 'en' and "id" not in (select "id" from "pages_backup_0032") and
    instr("body", 'Last updated: January 1, 2027.') > 0 and
    instr("body", 'says who the sponsor is. Some may be for our own other apps and services.') > 0 and
    instr("body", 'Anyone can report an ad through our [Contact us](/en/contact/) page. If any of this') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'Last updated: January 1, 2027.') > 0 and
      instr("blocks", 'says who the sponsor is. Some may be for our own other apps and services.') > 0 and
      instr("blocks", 'Anyone can report an ad through our [Contact us](/en/contact/) page. If any of this') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'Last updated: January 1, 2027.',
    'Last updated: January 2, 2027.'),
    'says who the sponsor is. Some may be for our own other apps and services.',
    'says who the sponsor is.'),
    'Anyone can report an ad through our [Contact us](/en/contact/) page. If any of this',
    'Anyone can report an ad from the menu on the ad itself, or through our [Contact us](/en/contact/) page. A report from the menu is sent without your account, even when you are signed in. We store which ad you reported, the reason, where the ad appeared, and any note you write, as described under “Reporting content without an account”. If any of this'),
  "blocks" = replace(replace(replace("blocks",
    'Last updated: January 1, 2027.',
    'Last updated: January 2, 2027.'),
    'says who the sponsor is. Some may be for our own other apps and services.',
    'says who the sponsor is.'),
    'Anyone can report an ad through our [Contact us](/en/contact/) page. If any of this',
    'Anyone can report an ad from the menu on the ad itself, or through our [Contact us](/en/contact/) page. A report from the menu is sent without your account, even when you are signed in. We store which ad you reported, the reason, where the ad appeared, and any note you write, as described under “Reporting content without an account”. If any of this'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'privacy' and "locale" = 'en' and "id" in (select "id" from "pages_backup_0032") and instr("body", 'Last updated: January 1, 2027.') > 0;

-- privacy, ar
insert into "pages_backup_0032"
  select * from "pages"
  where "slug" = 'privacy' and "locale" = 'ar' and "id" not in (select "id" from "pages_backup_0032") and
    instr("body", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0 and
    instr("body", 'ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.') > 0 and
    instr("body", 'يمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0 and
      instr("blocks", 'ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.') > 0 and
      instr("blocks", 'يمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'آخر تحديث: ١ يناير ٢٠٢٧.',
    'آخر تحديث: ٢ يناير ٢٠٢٧.'),
    'ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.',
    'ونذكر الجهة الراعية.'),
    'يمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا',
    'يمكن لأي شخص الإبلاغ عن إعلان من قائمة الإعلان نفسه، أو عبر صفحة [اتصل بنا](/ar/contact/). ويُرسل البلاغ من القائمة دون حسابك، حتى إن كنت قد سجّلت الدخول. ونخزّن الإعلان الذي أبلغت عنه والسبب ومكان ظهور الإعلان وأي ملاحظة تكتبها، كما هو موضّح في «الإبلاغ عن محتوى دون حساب». وإذا كان شيء من هذا'),
  "blocks" = replace(replace(replace("blocks",
    'آخر تحديث: ١ يناير ٢٠٢٧.',
    'آخر تحديث: ٢ يناير ٢٠٢٧.'),
    'ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.',
    'ونذكر الجهة الراعية.'),
    'يمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا',
    'يمكن لأي شخص الإبلاغ عن إعلان من قائمة الإعلان نفسه، أو عبر صفحة [اتصل بنا](/ar/contact/). ويُرسل البلاغ من القائمة دون حسابك، حتى إن كنت قد سجّلت الدخول. ونخزّن الإعلان الذي أبلغت عنه والسبب ومكان ظهور الإعلان وأي ملاحظة تكتبها، كما هو موضّح في «الإبلاغ عن محتوى دون حساب». وإذا كان شيء من هذا'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'privacy' and "locale" = 'ar' and "id" in (select "id" from "pages_backup_0032") and instr("body", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0;

-- terms, en
insert into "pages_backup_0032"
  select * from "pages"
  where "slug" = 'terms' and "locale" = 'en' and "id" not in (select "id" from "pages_backup_0032") and
    instr("body", 'Last updated: January 1, 2027.') > 0 and
    instr("body", 'in our apps, including ads for our own other apps and services. Our own team') > 0 and
    instr("body", 'Anyone can report an ad through our [Contact us](/en/contact/) page.') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'Last updated: January 1, 2027.') > 0 and
      instr("blocks", 'in our apps, including ads for our own other apps and services. Our own team') > 0 and
      instr("blocks", 'Anyone can report an ad through our [Contact us](/en/contact/) page.') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'Last updated: January 1, 2027.',
    'Last updated: January 2, 2027.'),
    'in our apps, including ads for our own other apps and services. Our own team',
    'in our apps. Our own team'),
    'Anyone can report an ad through our [Contact us](/en/contact/) page.',
    'Anyone can report an ad, without an account, from the menu on the ad itself or through our [Contact us](/en/contact/) page. We review the reports, and we may stop the ad.'),
  "blocks" = replace(replace(replace("blocks",
    'Last updated: January 1, 2027.',
    'Last updated: January 2, 2027.'),
    'in our apps, including ads for our own other apps and services. Our own team',
    'in our apps. Our own team'),
    'Anyone can report an ad through our [Contact us](/en/contact/) page.',
    'Anyone can report an ad, without an account, from the menu on the ad itself or through our [Contact us](/en/contact/) page. We review the reports, and we may stop the ad.'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'terms' and "locale" = 'en' and "id" in (select "id" from "pages_backup_0032") and instr("body", 'Last updated: January 1, 2027.') > 0;

-- terms, ar
insert into "pages_backup_0032"
  select * from "pages"
  where "slug" = 'terms' and "locale" = 'ar' and "id" not in (select "id" from "pages_backup_0032") and
    instr("body", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0 and
    instr("body", 'برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا') > 0 and
    instr("body", 'ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/).') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0 and
      instr("blocks", 'برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا') > 0 and
      instr("blocks", 'ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/).') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'آخر تحديث: ١ يناير ٢٠٢٧.',
    'آخر تحديث: ٢ يناير ٢٠٢٧.'),
    'برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا',
    'برعاية جهات أخرى. يراجع فريقنا'),
    'ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/).',
    'ويمكن لأي شخص الإبلاغ عن إعلان، دون حساب، من قائمة الإعلان نفسه أو عبر صفحة [اتصل بنا](/ar/contact/). نراجع هذه البلاغات، وقد نوقف الإعلان.'),
  "blocks" = replace(replace(replace("blocks",
    'آخر تحديث: ١ يناير ٢٠٢٧.',
    'آخر تحديث: ٢ يناير ٢٠٢٧.'),
    'برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا',
    'برعاية جهات أخرى. يراجع فريقنا'),
    'ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/).',
    'ويمكن لأي شخص الإبلاغ عن إعلان، دون حساب، من قائمة الإعلان نفسه أو عبر صفحة [اتصل بنا](/ar/contact/). نراجع هذه البلاغات، وقد نوقف الإعلان.'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'terms' and "locale" = 'ar' and "id" in (select "id" from "pages_backup_0032") and instr("body", 'آخر تحديث: ١ يناير ٢٠٢٧.') > 0;
