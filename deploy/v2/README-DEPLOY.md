# تركيب النسخة v2 على InfinityFree (مسار /v2، مش الموقع الحالي)

## 1) قاعدة البيانات
من لوحة تحكم InfinityFree: MySQL Databases → اعمل قاعدة جديدة اسمها مثلًا fishfarm.
هتلاقي: Host (زي sql104.infinityfree.com)، Database name (زي if0_12345678_fishfarm)، Username، Password.

## 2) عدّل الإعدادات
افتح api/config.php وعدّل:
- host / name / user / pass — بيانات القاعدة
- admin_pass — كلمة سر الدخول للتطبيق
- install_key — كلمة سر التركيب (أي كلمة تختارها)

## 3) ارفع الملفات
من Online File Manager أو FTP:
- محتوى site/ → جوّه htdocs/v2/
- محتوى api/ → جوّه htdocs/v2/api/

النتيجة:
htdocs/v2/index.html
htdocs/v2/assets/...
htdocs/v2/api/index.php
htdocs/v2/api/config.php

## 4) ركّب
افتح: https://<الدومين>/v2/api/install.php?key=المفتاح
لازم تشوف "تم التركيب". لو ظهر خطأ في القاعدة، راجع القيم في config.php.

## 5) امسح ملف التركيب
امسح htdocs/v2/api/install.php من السيرفر بعد النجاح.

## 6) اتأكد
- https://<الدومين>/v2/ → شاشة الدخول
- ادخل بـ admin وكلمة السر اللي في config.php
- https://<الدومين>/v2/api/health → لازم يرجع ok:true

## ملاحظة
مش بنغيّر htdocs/index.html ولا الموقع القديم في أي خطوة.
