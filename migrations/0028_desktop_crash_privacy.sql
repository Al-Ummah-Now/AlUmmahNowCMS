-- Update only the existing bilingual privacy policy. Preserve unrelated editorial changes.
-- migration-guard: allow-data-rewrite pages
create table if not exists "pages_backup_0028" as select * from "pages" where 0;

insert into "pages_backup_0028"
  select * from "pages"
  where "slug" = 'privacy' and "locale" in ('en', 'ar')
    and "id" not in (select "id" from "pages_backup_0028")
    and (instr("body", 'No remote crash logs from native apps') > 0 or instr("blocks", 'No remote crash logs from native apps') > 0
      or instr("body", 'لا إرسال لسجلات الأعطال من التطبيقات') > 0 or instr("blocks", 'لا إرسال لسجلات الأعطال من التطبيقات') > 0);

update "pages" set
  "body" = replace(replace(replace(replace("body",
    'What we do not collect', 'Diagnostics and data choices'),
    'ما لا نجمعه', 'التشخيص وخيارات البيانات'),
    'No remote crash logs from native apps: diagnostic logs in our native apps stay on your device.',
    'Desktop crash reports: on Windows and Linux, the Viewer, Studio, and Admin apps can send the app name and version, platform and operating system version, language, crash time, exception type, and scrubbed error message and stack trace to help fix crashes. Reports contain no account identifier. Crash reporting is on by default and can be turned off in the app’s settings. Usage diagnostics have their own setting and are off by default. Full diagnostic logs stay on your device.'),
    'لا إرسال لسجلات الأعطال من التطبيقات: تبقى سجلات التشخيص في التطبيقات الأصلية على جهازك فقط.',
    'تقارير أعطال سطح المكتب: يمكن لتطبيقات المشاهدة والأستوديو والإدارة على ويندوز ولينكس إرسال اسم التطبيق وإصداره والمنصة وإصدار نظام التشغيل واللغة ووقت العطل ونوع الاستثناء ورسالة الخطأ وتتبّع الاستدعاءات بعد تنقيتهما، للمساعدة في إصلاح الأعطال. لا تتضمن التقارير معرّف حسابك. إرسال تقارير الأعطال مفعّل افتراضيًا ويمكنك إيقافه من إعدادات التطبيق. لبيانات تشخيص الاستخدام إعداد مستقل وهي متوقفة افتراضيًا. تبقى سجلات التشخيص الكاملة على جهازك.'),
  "blocks" = replace(replace(replace(replace("blocks",
    'What we do not collect', 'Diagnostics and data choices'),
    'ما لا نجمعه', 'التشخيص وخيارات البيانات'),
    'No remote crash logs from native apps: diagnostic logs in our native apps stay on your device.',
    'Desktop crash reports: on Windows and Linux, the Viewer, Studio, and Admin apps can send the app name and version, platform and operating system version, language, crash time, exception type, and scrubbed error message and stack trace to help fix crashes. Reports contain no account identifier. Crash reporting is on by default and can be turned off in the app’s settings. Usage diagnostics have their own setting and are off by default. Full diagnostic logs stay on your device.'),
    'لا إرسال لسجلات الأعطال من التطبيقات: تبقى سجلات التشخيص في التطبيقات الأصلية على جهازك فقط.',
    'تقارير أعطال سطح المكتب: يمكن لتطبيقات المشاهدة والأستوديو والإدارة على ويندوز ولينكس إرسال اسم التطبيق وإصداره والمنصة وإصدار نظام التشغيل واللغة ووقت العطل ونوع الاستثناء ورسالة الخطأ وتتبّع الاستدعاءات بعد تنقيتهما، للمساعدة في إصلاح الأعطال. لا تتضمن التقارير معرّف حسابك. إرسال تقارير الأعطال مفعّل افتراضيًا ويمكنك إيقافه من إعدادات التطبيق. لبيانات تشخيص الاستخدام إعداد مستقل وهي متوقفة افتراضيًا. تبقى سجلات التشخيص الكاملة على جهازك.')
  where "id" in (select "id" from "pages_backup_0028");
