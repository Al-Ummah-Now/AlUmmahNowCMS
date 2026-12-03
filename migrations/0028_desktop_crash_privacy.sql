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
    'Desktop crash reports: Viewer and Studio on Windows and Linux, and Admin on Windows, can send the app name and version, platform and operating system version, language, crash time, exception type, and scrubbed error message and stack trace to help fix crashes. Reports contain no account identifier. We remove user names from personal home-folder paths. Each report also carries a random delivery identifier, a send time, and a fingerprint to group repeated crashes. Crash reporting is on by default. Turning it off in Settings stops new sends and deletes pending crash reports. Usage diagnostics have their own setting and are off by default where offered. Full diagnostic logs stay on your device.'),
    'لا إرسال لسجلات الأعطال من التطبيقات: تبقى سجلات التشخيص في التطبيقات الأصلية على جهازك فقط.',
    'تقارير أعطال سطح المكتب: يمكن لتطبيقي المشاهدة والأستوديو على ويندوز ولينكس، ولتطبيق الإدارة على ويندوز، إرسال اسم التطبيق وإصداره والمنصة وإصدار نظام التشغيل واللغة ووقت العطل ونوع الاستثناء ورسالة الخطأ وتتبّع الاستدعاءات بعد تنقيتهما، للمساعدة في إصلاح الأعطال. لا تتضمن التقارير معرّف حسابك. نحذف أسماء المستخدمين من مسارات المجلدات الشخصية. يتضمن كل تقرير أيضًا معرّف إرسال عشوائيًا ووقت الإرسال وبصمة لتجميع الأعطال المتكررة. إرسال تقارير الأعطال مفعّل افتراضيًا. يؤدي إيقافه من الإعدادات إلى إيقاف الإرسال الجديد وحذف تقارير الأعطال المعلّقة. لبيانات تشخيص الاستخدام إعداد مستقل، وهي متوقفة افتراضيًا حيث تتوفر. تبقى سجلات التشخيص الكاملة على جهازك.'),
  "blocks" = replace(replace(replace(replace("blocks",
    'What we do not collect', 'Diagnostics and data choices'),
    'ما لا نجمعه', 'التشخيص وخيارات البيانات'),
    'No remote crash logs from native apps: diagnostic logs in our native apps stay on your device.',
    'Desktop crash reports: Viewer and Studio on Windows and Linux, and Admin on Windows, can send the app name and version, platform and operating system version, language, crash time, exception type, and scrubbed error message and stack trace to help fix crashes. Reports contain no account identifier. We remove user names from personal home-folder paths. Each report also carries a random delivery identifier, a send time, and a fingerprint to group repeated crashes. Crash reporting is on by default. Turning it off in Settings stops new sends and deletes pending crash reports. Usage diagnostics have their own setting and are off by default where offered. Full diagnostic logs stay on your device.'),
    'لا إرسال لسجلات الأعطال من التطبيقات: تبقى سجلات التشخيص في التطبيقات الأصلية على جهازك فقط.',
    'تقارير أعطال سطح المكتب: يمكن لتطبيقي المشاهدة والأستوديو على ويندوز ولينكس، ولتطبيق الإدارة على ويندوز، إرسال اسم التطبيق وإصداره والمنصة وإصدار نظام التشغيل واللغة ووقت العطل ونوع الاستثناء ورسالة الخطأ وتتبّع الاستدعاءات بعد تنقيتهما، للمساعدة في إصلاح الأعطال. لا تتضمن التقارير معرّف حسابك. نحذف أسماء المستخدمين من مسارات المجلدات الشخصية. يتضمن كل تقرير أيضًا معرّف إرسال عشوائيًا ووقت الإرسال وبصمة لتجميع الأعطال المتكررة. إرسال تقارير الأعطال مفعّل افتراضيًا. يؤدي إيقافه من الإعدادات إلى إيقاف الإرسال الجديد وحذف تقارير الأعطال المعلّقة. لبيانات تشخيص الاستخدام إعداد مستقل، وهي متوقفة افتراضيًا حيث تتوفر. تبقى سجلات التشخيص الكاملة على جهازك.')
  where "id" in (select "id" from "pages_backup_0028");
