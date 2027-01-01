-- 0031_ads_policy_texts: the Privacy Policy and the Terms of Service say how ads and sponsorships work, and
-- the privacy texts match what the apps do today (optional sign-in, notifications, crash reports, providers).
-- The same texts are the built-in pages of www (AlUmmahNowUI apps/www/src/content/fallback).
-- Never edit this file after it is merged; add a new migration instead.
--
-- All or nothing per page and language: a row changes only when EVERY old sentence below is still in it word
-- for word, in the body and (when it has blocks) in the blocks. Everything else an editor wrote stays. One
-- missing sentence, and the row is left exactly as it was. Every changed row is first copied to
-- pages_backup_0031, so that table lists what was changed: no row there, nothing was changed.
--
-- How to tell from outside, for each of privacy/terms and en/ar: GET /api/public/v1/pages/<slug>?locale=<l>
--   404                                           no such page in this CMS: www shows its built-in text
--   200, "January 1, 2027" / «١ يناير ٢٠٢٧»        changed
--   200 with an older date                        an editor changed a sentence: edit the page in the CMS
-- migration-guard: allow-data-rewrite pages
create table if not exists "pages_backup_0031" as select * from "pages" where 0;

-- privacy, en
insert into "pages_backup_0031"
  select * from "pages"
  where "slug" = 'privacy' and "locale" = 'en' and "id" not in (select "id" from "pages_backup_0031") and
    instr("body", 'Last updated: November 26, 2026.') > 0 and
    instr("body", 'Anyone can watch public videos without signing in. Our native viewer apps (iPhone, iPad, Mac, Apple TV, Android, and Android TV) do not require an account and do not collect personal data: they only read the public catalog, site theme, and video streams. Your language and theme choices stay on your device.') > 0 and
    instr("body", 'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.') > 0 and
    instr("body", '(on the web, in Al Ummah Now Studio, or on Desktop)') > 0 and
    instr("body", 'your email address, display name, user ID,') > 0 and
    instr("body", '**Content you upload or create:** videos, Shorts, thumbnails,') > 0 and
    instr("body", '**Community activity (on the web):** comments, likes, channel subscriptions, watch history, moderation reports you submit, and consent records.') > 0 and
    instr("body", 'In Al Ummah Now Studio, when app attestation is enabled,') > 0 and
    instr("body", '- **No sensitive device permissions:** we do not collect') > 0 and
    instr("body", '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.') > 0 and
    instr("body", '## How we use information and AI tools') > 0 and
    instr("body", 'show your subscriptions and playlists, send emails you request,') > 0 and
    instr("body", '**Cloudflare:** hosting, storage, edge security, and Turnstile human verification.') > 0 and
    instr("body", '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.') > 0 and
    instr("body", '- **Retention:** account deletion stops') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'Last updated: November 26, 2026.') > 0 and
      instr("blocks", 'Anyone can watch public videos without signing in. Our native viewer apps (iPhone, iPad, Mac, Apple TV, Android, and Android TV) do not require an account and do not collect personal data: they only read the public catalog, site theme, and video streams. Your language and theme choices stay on your device.') > 0 and
      instr("blocks", 'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.') > 0 and
      instr("blocks", '(on the web, in Al Ummah Now Studio, or on Desktop)') > 0 and
      instr("blocks", 'your email address, display name, user ID,') > 0 and
      instr("blocks", '**Content you upload or create:** videos, Shorts, thumbnails,') > 0 and
      instr("blocks", '**Community activity (on the web):** comments, likes, channel subscriptions, watch history, moderation reports you submit, and consent records.') > 0 and
      instr("blocks", 'In Al Ummah Now Studio, when app attestation is enabled,') > 0 and
      instr("blocks", '- **No sensitive device permissions:** we do not collect') > 0 and
      instr("blocks", '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.') > 0 and
      instr("blocks", '## How we use information and AI tools') > 0 and
      instr("blocks", 'show your subscriptions and playlists, send emails you request,') > 0 and
      instr("blocks", '**Cloudflare:** hosting, storage, edge security, and Turnstile human verification.') > 0 and
      instr("blocks", '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.') > 0 and
      instr("blocks", '- **Retention:** account deletion stops') > 0));
update "pages" set
  "body" = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("body",
    'Last updated: November 26, 2026.',
    'Last updated: January 1, 2027.'),
    'Anyone can watch public videos without signing in. Our native viewer apps (iPhone, iPad, Mac, Apple TV, Android, and Android TV) do not require an account and do not collect personal data: they only read the public catalog, site theme, and video streams. Your language and theme choices stay on your device.',
    'Anyone can watch public videos on our websites and in our viewer apps without signing in. Signing in is optional. If you don''t sign in, the apps don''t send us your name, email address, or watch history. Your language and theme choices stay on your device.'),
    'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.',
    'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.

While you watch a live stream, signed in or not, we receive a random ID that is not linked to your account or device, so we can count how many people are watching. We keep it only in memory, with a hash of your network address, until about 75 seconds after you stop watching.'),
    '(on the web, in Al Ummah Now Studio, or on Desktop)',
    '(on our websites or in our apps)'),
    'your email address, display name, user ID,',
    'your email address, display name, any profile photo, cover photo, and bio you add, user ID,'),
    '**Content you upload or create:** videos, Shorts, thumbnails,',
    '**Content you upload or create:** videos, Shorts, live streams (the picture and sound you send while you are live), thumbnails,'),
    '**Community activity (on the web):** comments, likes, channel subscriptions, watch history, moderation reports you submit, and consent records.',
    '**Community activity (on our websites and in our apps):** comments, live chat messages, likes, poll votes, channel subscriptions, watch history, moderation reports you submit, and consent records.
- **Notifications:** if you allow notifications in one of our apps while signed in, we store the notification token from Apple or Google, a random installation ID, your language, and the app version. We remove them when you sign out.'),
    'In Al Ummah Now Studio, when app attestation is enabled,',
    'In Al Ummah Now Studio and our Android viewer app, when app attestation is enabled,'),
    '- **No sensitive device permissions:** we do not collect',
    '- **Android crash reports and diagnostics:** our apps for Android and Android TV send scrubbed crash reports and basic usage and playback figures only if you turn on Diagnostics & crash reports. It is off by default, and the figures contain no viewing history. Turning it off deletes reports that are still waiting to be sent. Our apps for iPhone, iPad, Mac, and Apple TV do not send us crash reports.
- **Data we do not collect:** we do not collect'),
    '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.',
    '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.
- **Visitor count:** on our main website and our developer website, Cloudflare counts visits for us: the page, the country, the browser, the type of device, the site you came from, and how fast the page loads. It uses no cookies and does not identify you. This count does not depend on your Privacy settings.'),
    '## How we use information and AI tools',
    '## Ads and sponsorships

Our websites and apps may show ads and sponsored messages. Our own team reviews and places each one. Each is labeled as an ad and says who the sponsor is. Some may be for our own other apps and services.

- **Not chosen from your data:** we do not choose ads from your watch history, activity, or profile. They may depend on where they appear: the language, the platform, or the page or topic.
- **No ad networks:** we use no outside ad networks, advertising SDKs, advertising ID, or cross-app tracking. We do not sell your personal data or give it to sponsors.
- **What we count:** we count how many times an ad is seen and opened. We share only these totals with the sponsor.
- **When you open an ad:** its link leads to the sponsor''s own site or app, where the sponsor''s privacy policy applies.

Anyone can report an ad through our [Contact us](/en/contact/) page. If any of this is going to change, we will update this policy first.

## How we use information and AI tools'),
    'show your subscriptions and playlists, send emails you request,',
    'show your subscriptions and playlists, suggest videos, send the notifications and emails you ask for,'),
    '**Cloudflare:** hosting, storage, edge security, and Turnstile human verification.',
    '**Cloudflare:** hosting, storage, edge security, Turnstile human verification, and the AI models that help with captions, translations, and content checks.'),
    '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.',
    '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.
- **Hetzner:** the server that receives live streams sent from OBS or other streaming software.
- **Apple and Google:** delivering app notifications and, when enabled, checking that requests come from our genuine apps.'),
    '- **Retention:** account deletion stops',
    '- **Retention:** we delete a video from your watch history 18 months after you last watched it, and you can remove it sooner yourself. We keep an archive of activity, such as views and likes, for 13 months, with user IDs replaced by codes. Account deletion stops'),
  "blocks" = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("blocks",
    'Last updated: November 26, 2026.',
    'Last updated: January 1, 2027.'),
    'Anyone can watch public videos without signing in. Our native viewer apps (iPhone, iPad, Mac, Apple TV, Android, and Android TV) do not require an account and do not collect personal data: they only read the public catalog, site theme, and video streams. Your language and theme choices stay on your device.',
    'Anyone can watch public videos on our websites and in our viewer apps without signing in. Signing in is optional. If you don''t sign in, the apps don''t send us your name, email address, or watch history. Your language and theme choices stay on your device.'),
    'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.',
    'On our websites, your language preference, theme choice, and consent settings are stored locally in your browser.\n\nWhile you watch a live stream, signed in or not, we receive a random ID that is not linked to your account or device, so we can count how many people are watching. We keep it only in memory, with a hash of your network address, until about 75 seconds after you stop watching.'),
    '(on the web, in Al Ummah Now Studio, or on Desktop)',
    '(on our websites or in our apps)'),
    'your email address, display name, user ID,',
    'your email address, display name, any profile photo, cover photo, and bio you add, user ID,'),
    '**Content you upload or create:** videos, Shorts, thumbnails,',
    '**Content you upload or create:** videos, Shorts, live streams (the picture and sound you send while you are live), thumbnails,'),
    '**Community activity (on the web):** comments, likes, channel subscriptions, watch history, moderation reports you submit, and consent records.',
    '**Community activity (on our websites and in our apps):** comments, live chat messages, likes, poll votes, channel subscriptions, watch history, moderation reports you submit, and consent records.\n- **Notifications:** if you allow notifications in one of our apps while signed in, we store the notification token from Apple or Google, a random installation ID, your language, and the app version. We remove them when you sign out.'),
    'In Al Ummah Now Studio, when app attestation is enabled,',
    'In Al Ummah Now Studio and our Android viewer app, when app attestation is enabled,'),
    '- **No sensitive device permissions:** we do not collect',
    '- **Android crash reports and diagnostics:** our apps for Android and Android TV send scrubbed crash reports and basic usage and playback figures only if you turn on Diagnostics & crash reports. It is off by default, and the figures contain no viewing history. Turning it off deletes reports that are still waiting to be sent. Our apps for iPhone, iPad, Mac, and Apple TV do not send us crash reports.\n- **Data we do not collect:** we do not collect'),
    '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.',
    '- **Optional web analytics:** on our websites, optional analytics, experiments, and performance preferences stay off unless you choose to turn them on in Privacy settings, and you can revoke consent at any time.\n- **Visitor count:** on our main website and our developer website, Cloudflare counts visits for us: the page, the country, the browser, the type of device, the site you came from, and how fast the page loads. It uses no cookies and does not identify you. This count does not depend on your Privacy settings.'),
    '## How we use information and AI tools',
    '## Ads and sponsorships\n\nOur websites and apps may show ads and sponsored messages. Our own team reviews and places each one. Each is labeled as an ad and says who the sponsor is. Some may be for our own other apps and services.\n\n- **Not chosen from your data:** we do not choose ads from your watch history, activity, or profile. They may depend on where they appear: the language, the platform, or the page or topic.\n- **No ad networks:** we use no outside ad networks, advertising SDKs, advertising ID, or cross-app tracking. We do not sell your personal data or give it to sponsors.\n- **What we count:** we count how many times an ad is seen and opened. We share only these totals with the sponsor.\n- **When you open an ad:** its link leads to the sponsor''s own site or app, where the sponsor''s privacy policy applies.\n\nAnyone can report an ad through our [Contact us](/en/contact/) page. If any of this is going to change, we will update this policy first.\n\n## How we use information and AI tools'),
    'show your subscriptions and playlists, send emails you request,',
    'show your subscriptions and playlists, suggest videos, send the notifications and emails you ask for,'),
    '**Cloudflare:** hosting, storage, edge security, and Turnstile human verification.',
    '**Cloudflare:** hosting, storage, edge security, Turnstile human verification, and the AI models that help with captions, translations, and content checks.'),
    '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.',
    '- **DeepL:** optional translation of creator-submitted titles, descriptions, and captions when enabled by administrators.\n- **Hetzner:** the server that receives live streams sent from OBS or other streaming software.\n- **Apple and Google:** delivering app notifications and, when enabled, checking that requests come from our genuine apps.'),
    '- **Retention:** account deletion stops',
    '- **Retention:** we delete a video from your watch history 18 months after you last watched it, and you can remove it sooner yourself. We keep an archive of activity, such as views and likes, for 13 months, with user IDs replaced by codes. Account deletion stops'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'privacy' and "locale" = 'en' and "id" in (select "id" from "pages_backup_0031") and instr("body", 'Last updated: November 26, 2026.') > 0;

-- privacy, ar
insert into "pages_backup_0031"
  select * from "pages"
  where "slug" = 'privacy' and "locale" = 'ar' and "id" not in (select "id" from "pages_backup_0031") and
    instr("body", 'آخر تحديث: ٢٦ نوفمبر ٢٠٢٦.') > 0 and
    instr("body", 'يمكن لأي شخص مشاهدة المرئيات العامة دون تسجيل الدخول. تطبيقات المشاهدة الأصلية (على iPhone وiPad وMac وApple TV وAndroid وAndroid TV) لا تتطلب حسابًا ولا تجمع بيانات شخصية، بل تقرأ الفهرس العام ومظهر الموقع وبث المرئيات فقط، وتبقى إعدادات اللغة والمظهر على جهازك.') > 0 and
    instr("body", 'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.') > 0 and
    instr("body", '(على الويب أو في أستوديو الأمة الآن أو على سطح المكتب)') > 0 and
    instr("body", 'عنوان بريدك الإلكتروني واسم العرض ومعرّف المستخدم') > 0 and
    instr("body", '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والصور المصغّرة') > 0 and
    instr("body", '**نشاط المجتمع (على الويب):** التعليقات والإعجابات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.') > 0 and
    instr("body", 'وفي أستوديو الأمة الآن، عند تفعيل التحقق من التطبيق،') > 0 and
    instr("body", '- **لا أذونات حسّاسة للجهاز:** لا نجمع') > 0 and
    instr("body", '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.') > 0 and
    instr("body", '## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي') > 0 and
    instr("body", 'وعرض اشتراكاتك وقوائم تشغيلك وإرسال الرسائل التي تطلبها') > 0 and
    instr("body", '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile.') > 0 and
    instr("body", '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.') > 0 and
    instr("body", '- **مدة الاحتفاظ:** يؤدي حذف الحساب') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'آخر تحديث: ٢٦ نوفمبر ٢٠٢٦.') > 0 and
      instr("blocks", 'يمكن لأي شخص مشاهدة المرئيات العامة دون تسجيل الدخول. تطبيقات المشاهدة الأصلية (على iPhone وiPad وMac وApple TV وAndroid وAndroid TV) لا تتطلب حسابًا ولا تجمع بيانات شخصية، بل تقرأ الفهرس العام ومظهر الموقع وبث المرئيات فقط، وتبقى إعدادات اللغة والمظهر على جهازك.') > 0 and
      instr("blocks", 'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.') > 0 and
      instr("blocks", '(على الويب أو في أستوديو الأمة الآن أو على سطح المكتب)') > 0 and
      instr("blocks", 'عنوان بريدك الإلكتروني واسم العرض ومعرّف المستخدم') > 0 and
      instr("blocks", '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والصور المصغّرة') > 0 and
      instr("blocks", '**نشاط المجتمع (على الويب):** التعليقات والإعجابات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.') > 0 and
      instr("blocks", 'وفي أستوديو الأمة الآن، عند تفعيل التحقق من التطبيق،') > 0 and
      instr("blocks", '- **لا أذونات حسّاسة للجهاز:** لا نجمع') > 0 and
      instr("blocks", '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.') > 0 and
      instr("blocks", '## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي') > 0 and
      instr("blocks", 'وعرض اشتراكاتك وقوائم تشغيلك وإرسال الرسائل التي تطلبها') > 0 and
      instr("blocks", '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile.') > 0 and
      instr("blocks", '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.') > 0 and
      instr("blocks", '- **مدة الاحتفاظ:** يؤدي حذف الحساب') > 0));
update "pages" set
  "body" = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("body",
    'آخر تحديث: ٢٦ نوفمبر ٢٠٢٦.',
    'آخر تحديث: ١ يناير ٢٠٢٧.'),
    'يمكن لأي شخص مشاهدة المرئيات العامة دون تسجيل الدخول. تطبيقات المشاهدة الأصلية (على iPhone وiPad وMac وApple TV وAndroid وAndroid TV) لا تتطلب حسابًا ولا تجمع بيانات شخصية، بل تقرأ الفهرس العام ومظهر الموقع وبث المرئيات فقط، وتبقى إعدادات اللغة والمظهر على جهازك.',
    'يمكن لأي شخص مشاهدة المرئيات العامة في مواقعنا وتطبيقات المشاهدة دون تسجيل الدخول، فالتسجيل اختياري. وإن لم تسجّل دخولك، فلا ترسل إلينا التطبيقات اسمك ولا عنوان بريدك الإلكتروني ولا سجل مشاهدتك. وتبقى إعدادات اللغة والمظهر على جهازك.'),
    'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.',
    'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.

وعند مشاهدة بث مباشر، سواء سجّلت دخولك أم لا، يصلنا معرّف عشوائي لا يرتبط بحسابك ولا بجهازك لنعرف عدد المشاهدين. ونحتفظ به في الذاكرة المؤقتة فقط، مع قيمة تجزئة لعنوان شبكتك، إلى ما بعد توقفك عن المشاهدة بنحو ٧٥ ثانية.'),
    '(على الويب أو في أستوديو الأمة الآن أو على سطح المكتب)',
    '(في مواقعنا أو في تطبيقاتنا)'),
    'عنوان بريدك الإلكتروني واسم العرض ومعرّف المستخدم',
    'عنوان بريدك الإلكتروني واسم العرض، وما تضيفه من صورة شخصية وصورة غلاف ونبذة، ومعرّف المستخدم'),
    '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والصور المصغّرة',
    '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والبث المباشر (ما ترسله من صورة وصوت أثناء البث) والصور المصغّرة'),
    '**نشاط المجتمع (على الويب):** التعليقات والإعجابات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.',
    '**نشاط المجتمع (في مواقعنا وتطبيقاتنا):** التعليقات ورسائل المحادثة المباشرة والإعجابات وأصواتك في الاستطلاعات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.
- **الإشعارات:** إذا سمحت بالإشعارات في أحد تطبيقاتنا وأنت مسجّل الدخول، نحفظ رمز الإشعارات الذي تصدره Apple أو Google ومعرّف تثبيت عشوائيًا ولغتك وإصدار التطبيق. ونحذفها عند تسجيل خروجك.'),
    'وفي أستوديو الأمة الآن، عند تفعيل التحقق من التطبيق،',
    'وفي أستوديو الأمة الآن وتطبيق المشاهدة على Android، عند تفعيل التحقق من التطبيق،'),
    '- **لا أذونات حسّاسة للجهاز:** لا نجمع',
    '- **تقارير الأعطال والتشخيص على Android:** لا ترسل تطبيقاتنا على Android وAndroid TV تقارير أعطال منقّحة وأرقامًا أساسية عن الاستخدام والتشغيل إلا إذا فعّلت خيار التشخيص وتقارير الأعطال. وهو متوقف افتراضيًا، ولا تتضمن هذه الأرقام سجل مشاهدتك. ويؤدي إيقافه إلى حذف التقارير التي لم تُرسل بعد. أما تطبيقاتنا على iPhone وiPad وMac وApple TV فلا ترسل إلينا تقارير أعطال.
- **بيانات لا نجمعها:** لا نجمع'),
    '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.',
    '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.
- **عدد الزيارات:** في موقعنا الرئيسي وموقع المطوّرين، تحسب لنا Cloudflare الزيارات: الصفحة والبلد والمتصفح ونوع الجهاز والموقع الذي جئت منه وسرعة تحميل الصفحة. ولا تستخدم لذلك ملفات تعريف الارتباط ولا تحدّد هويتك. ولا يرتبط هذا العدّ بإعدادات الخصوصية لديك.'),
    '## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي',
    '## الإعلانات والرعايات

قد تعرض مواقعنا وتطبيقاتنا إعلانات ورسائل برعاية جهات أخرى. يراجع فريقنا كل إعلان وينشره بنفسه، ونوضّح أنه إعلان ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.

- **لا نختارها من بياناتك:** لا نختار الإعلانات بناءً على سجل مشاهدتك ولا نشاطك ولا ملفك الشخصي. وقد تختلف بحسب مكان ظهورها: اللغة أو المنصة أو الصفحة أو الموضوع.
- **لا شبكات إعلانية:** لا نستخدم شبكات إعلانية خارجية ولا حزم إعلانات ولا معرّف الإعلانات، ولا نتتبّعك بين التطبيقات. ولا نبيع بياناتك الشخصية ولا نعطيها للجهات الراعية.
- **ما نحسبه:** نحسب عدد مرات مشاهدة الإعلان وعدد مرات فتحه، ولا نشارك مع الجهة الراعية إلا هذه الأعداد الإجمالية.
- **عند فتح إعلان:** ينقلك رابطه إلى موقع الجهة الراعية أو تطبيقها، وتسري هناك سياسة الخصوصية الخاصة بها.

يمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا سيتغيّر، فسنحدّث هذه السياسة أولًا.

## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي'),
    'وعرض اشتراكاتك وقوائم تشغيلك وإرسال الرسائل التي تطلبها',
    'وعرض اشتراكاتك وقوائم تشغيلك واقتراح المرئيات وإرسال الإشعارات والرسائل التي تطلبها'),
    '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile.',
    '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile، ونماذج الذكاء الاصطناعي التي تساعد في الترجمة النصية والترجمات وفحص المحتوى.'),
    '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.',
    '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.
- **Hetzner:** الخادم الذي يستقبل البث المباشر المرسل من OBS أو غيره من برامج البث.
- **Apple وGoogle:** إيصال إشعارات التطبيقات، والتحقق عند تفعيله من أن الطلبات صادرة عن تطبيقاتنا الأصلية.'),
    '- **مدة الاحتفاظ:** يؤدي حذف الحساب',
    '- **مدة الاحتفاظ:** نحذف كل مادة من سجل مشاهدتك بعد ١٨ شهرًا من آخر مشاهدة لها، ويمكنك حذفها قبل ذلك بنفسك. ونحتفظ بأرشيف للنشاط، مثل المشاهدات والإعجابات، لمدة ١٣ شهرًا، ونضع فيه رموزًا بدل معرّفات المستخدمين. ويؤدي حذف الحساب'),
  "blocks" = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace("blocks",
    'آخر تحديث: ٢٦ نوفمبر ٢٠٢٦.',
    'آخر تحديث: ١ يناير ٢٠٢٧.'),
    'يمكن لأي شخص مشاهدة المرئيات العامة دون تسجيل الدخول. تطبيقات المشاهدة الأصلية (على iPhone وiPad وMac وApple TV وAndroid وAndroid TV) لا تتطلب حسابًا ولا تجمع بيانات شخصية، بل تقرأ الفهرس العام ومظهر الموقع وبث المرئيات فقط، وتبقى إعدادات اللغة والمظهر على جهازك.',
    'يمكن لأي شخص مشاهدة المرئيات العامة في مواقعنا وتطبيقات المشاهدة دون تسجيل الدخول، فالتسجيل اختياري. وإن لم تسجّل دخولك، فلا ترسل إلينا التطبيقات اسمك ولا عنوان بريدك الإلكتروني ولا سجل مشاهدتك. وتبقى إعدادات اللغة والمظهر على جهازك.'),
    'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.',
    'وعلى مواقعنا، تُحفظ تفضيلات اللغة والمظهر وخيارات الموافقة محليًا في متصفحك.\n\nوعند مشاهدة بث مباشر، سواء سجّلت دخولك أم لا، يصلنا معرّف عشوائي لا يرتبط بحسابك ولا بجهازك لنعرف عدد المشاهدين. ونحتفظ به في الذاكرة المؤقتة فقط، مع قيمة تجزئة لعنوان شبكتك، إلى ما بعد توقفك عن المشاهدة بنحو ٧٥ ثانية.'),
    '(على الويب أو في أستوديو الأمة الآن أو على سطح المكتب)',
    '(في مواقعنا أو في تطبيقاتنا)'),
    'عنوان بريدك الإلكتروني واسم العرض ومعرّف المستخدم',
    'عنوان بريدك الإلكتروني واسم العرض، وما تضيفه من صورة شخصية وصورة غلاف ونبذة، ومعرّف المستخدم'),
    '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والصور المصغّرة',
    '**المحتوى الذي ترفعه أو تنشئه:** المرئيات والمقاطع القصيرة والبث المباشر (ما ترسله من صورة وصوت أثناء البث) والصور المصغّرة'),
    '**نشاط المجتمع (على الويب):** التعليقات والإعجابات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.',
    '**نشاط المجتمع (في مواقعنا وتطبيقاتنا):** التعليقات ورسائل المحادثة المباشرة والإعجابات وأصواتك في الاستطلاعات والاشتراكات في القنوات وسجل المشاهدة والبلاغات التي تقدّمها وسجلات الموافقة.\n- **الإشعارات:** إذا سمحت بالإشعارات في أحد تطبيقاتنا وأنت مسجّل الدخول، نحفظ رمز الإشعارات الذي تصدره Apple أو Google ومعرّف تثبيت عشوائيًا ولغتك وإصدار التطبيق. ونحذفها عند تسجيل خروجك.'),
    'وفي أستوديو الأمة الآن، عند تفعيل التحقق من التطبيق،',
    'وفي أستوديو الأمة الآن وتطبيق المشاهدة على Android، عند تفعيل التحقق من التطبيق،'),
    '- **لا أذونات حسّاسة للجهاز:** لا نجمع',
    '- **تقارير الأعطال والتشخيص على Android:** لا ترسل تطبيقاتنا على Android وAndroid TV تقارير أعطال منقّحة وأرقامًا أساسية عن الاستخدام والتشغيل إلا إذا فعّلت خيار التشخيص وتقارير الأعطال. وهو متوقف افتراضيًا، ولا تتضمن هذه الأرقام سجل مشاهدتك. ويؤدي إيقافه إلى حذف التقارير التي لم تُرسل بعد. أما تطبيقاتنا على iPhone وiPad وMac وApple TV فلا ترسل إلينا تقارير أعطال.\n- **بيانات لا نجمعها:** لا نجمع'),
    '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.',
    '- **تحليلات الويب اختيارية:** على مواقعنا، تبقى التحليلات والتجارب وقياس الأداء متوقفة ما لم تمنح موافقتك في إعدادات الخصوصية، ويمكنك سحب موافقتك في أي وقت.\n- **عدد الزيارات:** في موقعنا الرئيسي وموقع المطوّرين، تحسب لنا Cloudflare الزيارات: الصفحة والبلد والمتصفح ونوع الجهاز والموقع الذي جئت منه وسرعة تحميل الصفحة. ولا تستخدم لذلك ملفات تعريف الارتباط ولا تحدّد هويتك. ولا يرتبط هذا العدّ بإعدادات الخصوصية لديك.'),
    '## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي',
    '## الإعلانات والرعايات\n\nقد تعرض مواقعنا وتطبيقاتنا إعلانات ورسائل برعاية جهات أخرى. يراجع فريقنا كل إعلان وينشره بنفسه، ونوضّح أنه إعلان ونذكر الجهة الراعية. وقد يكون بعضها لتطبيقاتنا وخدماتنا الأخرى.\n\n- **لا نختارها من بياناتك:** لا نختار الإعلانات بناءً على سجل مشاهدتك ولا نشاطك ولا ملفك الشخصي. وقد تختلف بحسب مكان ظهورها: اللغة أو المنصة أو الصفحة أو الموضوع.\n- **لا شبكات إعلانية:** لا نستخدم شبكات إعلانية خارجية ولا حزم إعلانات ولا معرّف الإعلانات، ولا نتتبّعك بين التطبيقات. ولا نبيع بياناتك الشخصية ولا نعطيها للجهات الراعية.\n- **ما نحسبه:** نحسب عدد مرات مشاهدة الإعلان وعدد مرات فتحه، ولا نشارك مع الجهة الراعية إلا هذه الأعداد الإجمالية.\n- **عند فتح إعلان:** ينقلك رابطه إلى موقع الجهة الراعية أو تطبيقها، وتسري هناك سياسة الخصوصية الخاصة بها.\n\nيمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وإذا كان شيء من هذا سيتغيّر، فسنحدّث هذه السياسة أولًا.\n\n## كيف نستخدم المعلومات وأدوات الذكاء الاصطناعي'),
    'وعرض اشتراكاتك وقوائم تشغيلك وإرسال الرسائل التي تطلبها',
    'وعرض اشتراكاتك وقوائم تشغيلك واقتراح المرئيات وإرسال الإشعارات والرسائل التي تطلبها'),
    '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile.',
    '**Cloudflare:** الاستضافة والتخزين وحماية الشبكة والتحقق البشري Turnstile، ونماذج الذكاء الاصطناعي التي تساعد في الترجمة النصية والترجمات وفحص المحتوى.'),
    '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.',
    '- **DeepL:** الترجمة الاختيارية للعناوين والأوصاف والنصوص التي يقدّمها صنّاع المحتوى عند تفعيلها من الإدارة.\n- **Hetzner:** الخادم الذي يستقبل البث المباشر المرسل من OBS أو غيره من برامج البث.\n- **Apple وGoogle:** إيصال إشعارات التطبيقات، والتحقق عند تفعيله من أن الطلبات صادرة عن تطبيقاتنا الأصلية.'),
    '- **مدة الاحتفاظ:** يؤدي حذف الحساب',
    '- **مدة الاحتفاظ:** نحذف كل مادة من سجل مشاهدتك بعد ١٨ شهرًا من آخر مشاهدة لها، ويمكنك حذفها قبل ذلك بنفسك. ونحتفظ بأرشيف للنشاط، مثل المشاهدات والإعجابات، لمدة ١٣ شهرًا، ونضع فيه رموزًا بدل معرّفات المستخدمين. ويؤدي حذف الحساب'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'privacy' and "locale" = 'ar' and "id" in (select "id" from "pages_backup_0031") and instr("body", 'آخر تحديث: ٢٦ نوفمبر ٢٠٢٦.') > 0;

-- terms, en
insert into "pages_backup_0031"
  select * from "pages"
  where "slug" = 'terms' and "locale" = 'en' and "id" not in (select "id" from "pages_backup_0031") and
    instr("body", 'Last updated: November 24, 2026.') > 0 and
    instr("body", 'creators can block users on their channels. Anyone can also report concerns') > 0 and
    instr("body", '## Availability and updates') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'Last updated: November 24, 2026.') > 0 and
      instr("blocks", 'creators can block users on their channels. Anyone can also report concerns') > 0 and
      instr("blocks", '## Availability and updates') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'Last updated: November 24, 2026.',
    'Last updated: January 1, 2027.'),
    'creators can block users on their channels. Anyone can also report concerns',
    'creators can block users on their channels. You can also report content from our viewer apps for phones, tablets, and computers. Anyone can also report concerns'),
    '## Availability and updates',
    '## Ads and sponsorships

We may show ads and sponsored messages on our websites and in our apps, including ads for our own other apps and services. Our own team reviews and places each one. Each is labeled as an ad and says who the sponsor is.

Showing an ad does not mean that we endorse the sponsor or its products. The creator whose video it appears beside has not endorsed it either. Sponsors do not decide what we publish or how we moderate. If you open an ad''s link, the sponsor''s own terms and privacy policy apply there. Anyone can report an ad through our [Contact us](/en/contact/) page. Our [Privacy Policy](/en/privacy/) explains what we count and what we never share with sponsors.

## Availability and updates'),
  "blocks" = replace(replace(replace("blocks",
    'Last updated: November 24, 2026.',
    'Last updated: January 1, 2027.'),
    'creators can block users on their channels. Anyone can also report concerns',
    'creators can block users on their channels. You can also report content from our viewer apps for phones, tablets, and computers. Anyone can also report concerns'),
    '## Availability and updates',
    '## Ads and sponsorships\n\nWe may show ads and sponsored messages on our websites and in our apps, including ads for our own other apps and services. Our own team reviews and places each one. Each is labeled as an ad and says who the sponsor is.\n\nShowing an ad does not mean that we endorse the sponsor or its products. The creator whose video it appears beside has not endorsed it either. Sponsors do not decide what we publish or how we moderate. If you open an ad''s link, the sponsor''s own terms and privacy policy apply there. Anyone can report an ad through our [Contact us](/en/contact/) page. Our [Privacy Policy](/en/privacy/) explains what we count and what we never share with sponsors.\n\n## Availability and updates'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'terms' and "locale" = 'en' and "id" in (select "id" from "pages_backup_0031") and instr("body", 'Last updated: November 24, 2026.') > 0;

-- terms, ar
insert into "pages_backup_0031"
  select * from "pages"
  where "slug" = 'terms' and "locale" = 'ar' and "id" not in (select "id" from "pages_backup_0031") and
    instr("body", 'آخر تحديث: ٢٤ نوفمبر ٢٠٢٦.') > 0 and
    instr("body", 'حظر المستخدمين في قنواتهم، ويمكن لأي شخص الإبلاغ عن المخاوف') > 0 and
    instr("body", '## توفّر الخدمة والتحديثات') > 0 and
    (coalesce("blocks", '') in ('', '[]', 'null') or (
      instr("blocks", 'آخر تحديث: ٢٤ نوفمبر ٢٠٢٦.') > 0 and
      instr("blocks", 'حظر المستخدمين في قنواتهم، ويمكن لأي شخص الإبلاغ عن المخاوف') > 0 and
      instr("blocks", '## توفّر الخدمة والتحديثات') > 0));
update "pages" set
  "body" = replace(replace(replace("body",
    'آخر تحديث: ٢٤ نوفمبر ٢٠٢٦.',
    'آخر تحديث: ١ يناير ٢٠٢٧.'),
    'حظر المستخدمين في قنواتهم، ويمكن لأي شخص الإبلاغ عن المخاوف',
    'حظر المستخدمين في قنواتهم. ويمكنك الإبلاغ عن المحتوى أيضًا من تطبيقات المشاهدة على الهواتف والأجهزة اللوحية والحواسيب، ويمكن لأي شخص الإبلاغ عن المخاوف'),
    '## توفّر الخدمة والتحديثات',
    '## الإعلانات والرعايات

قد نعرض في مواقعنا وتطبيقاتنا إعلانات ورسائل برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا كل إعلان وينشره بنفسه، ونوضّح أنه إعلان ونذكر الجهة الراعية.

لا يعني ظهور إعلان أننا نزكّي الجهة الراعية أو منتجاتها، ولا أن صانع المحتوى الذي يظهر الإعلان بجانب مرئياته يزكّيها. ولا تقرّر الجهات الراعية ما ننشره ولا كيف نشرف على المحتوى. وإذا فتحت رابط إعلان، فستسري هناك شروط الجهة الراعية وسياسة الخصوصية الخاصة بها. ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وتوضّح [سياسة الخصوصية](/ar/privacy/) ما نحسبه وما لا نشاركه أبدًا مع الجهات الراعية.

## توفّر الخدمة والتحديثات'),
  "blocks" = replace(replace(replace("blocks",
    'آخر تحديث: ٢٤ نوفمبر ٢٠٢٦.',
    'آخر تحديث: ١ يناير ٢٠٢٧.'),
    'حظر المستخدمين في قنواتهم، ويمكن لأي شخص الإبلاغ عن المخاوف',
    'حظر المستخدمين في قنواتهم. ويمكنك الإبلاغ عن المحتوى أيضًا من تطبيقات المشاهدة على الهواتف والأجهزة اللوحية والحواسيب، ويمكن لأي شخص الإبلاغ عن المخاوف'),
    '## توفّر الخدمة والتحديثات',
    '## الإعلانات والرعايات\n\nقد نعرض في مواقعنا وتطبيقاتنا إعلانات ورسائل برعاية جهات أخرى، ومنها إعلانات لتطبيقاتنا وخدماتنا الأخرى. يراجع فريقنا كل إعلان وينشره بنفسه، ونوضّح أنه إعلان ونذكر الجهة الراعية.\n\nلا يعني ظهور إعلان أننا نزكّي الجهة الراعية أو منتجاتها، ولا أن صانع المحتوى الذي يظهر الإعلان بجانب مرئياته يزكّيها. ولا تقرّر الجهات الراعية ما ننشره ولا كيف نشرف على المحتوى. وإذا فتحت رابط إعلان، فستسري هناك شروط الجهة الراعية وسياسة الخصوصية الخاصة بها. ويمكن لأي شخص الإبلاغ عن إعلان عبر صفحة [اتصل بنا](/ar/contact/). وتوضّح [سياسة الخصوصية](/ar/privacy/) ما نحسبه وما لا نشاركه أبدًا مع الجهات الراعية.\n\n## توفّر الخدمة والتحديثات'),
  "updated_at" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  where "slug" = 'terms' and "locale" = 'ar' and "id" in (select "id" from "pages_backup_0031") and instr("body", 'آخر تحديث: ٢٤ نوفمبر ٢٠٢٦.') > 0;
