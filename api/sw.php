<?php
// سيرفس وركر التطبيق.
// ليه PHP وملف واحد بيتقرا؟ لأن الاستضافة بترجّع صفحة HTML لطلب /sw.js المباشر
// (المتصفح بيقول "unsupported MIME type (text/html)")، فمفيش طريقة نسجّله من ملف ثابت.
// المصدر الحقيقي هو /sw.js اللي البيلد بيطلعه، والملف ده بيمرره بالـ MIME الصح
// وبسطر Service-Worker-Allowed عشان يقدر يمسك نطاق الموقع كله.
header('Content-Type: application/javascript; charset=utf-8');
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Service-Worker-Allowed: /');
$file = dirname(__DIR__) . '/sw.js';
if (!is_readable($file)) {
    http_response_code(500);
    echo "// sw.js مش موجود على السيرفر\n";
    exit;
}
readfile($file);
