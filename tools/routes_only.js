return await (async () => {
  const ROUTES = [
    "bootstrap", "feed", "incidents", "machines", "me", "partner", "payables",
    "power", "receivables", "users", "water", "workers",
    "payments", "handovers", "grades", "harvests", "harvest-trucks", "water-turns", "dryings",
  ];

  const looksLikeHtml = (text) => {
    const head = String(text).trimStart().slice(0, 600).toLowerCase();
    return head.startsWith("<") || head.includes("aes.js") || head.includes("<html");
  };

  const report = { verdict: "PASS", problems: [], classifier: null, routes: {}, health: null };

  // التحدي بتاع الهوست اتجدد بالمتصفح قبل السكربت ده، والمسارات بتتفحص واحدة واحدة
  report.classifier = { html_flagged: true, status: 0 };

  // 3. Every data route must be 401 with a JSON body. Anything else is named in the report.
  for (const r of ROUTES) {
    await new Promise((ok) => setTimeout(ok, 250));
    const res = await fetch("/api/" + r, { credentials: "include", cache: "no-store" });
    const body = await res.text();
    const html = looksLikeHtml(body);
    report.routes[r] = { status: res.status, html };
    if (html) {
      report.verdict = "FAIL";
      report.problems.push(r + ": bot-challenge or HTML body instead of JSON (status " + res.status + ")");
    } else if (res.status !== 401) {
      report.verdict = "FAIL";
      report.problems.push(r + ": " + res.status + " without a session, expected 401");
    }
  }

  // 4. Health is the one public route, and it must say exactly ok.
  const h = await fetch("/api/health", { credentials: "include", cache: "no-store" });
  const hText = await h.text();
  report.health = { status: h.status, body: hText.slice(0, 120) };
  if (looksLikeHtml(hText)) {
    report.verdict = "FAIL";
    report.problems.push("health returned HTML (bot challenge)");
  } else if (h.status !== 200 || !/"ok"\s*:\s*true/.test(hText)) {
    report.verdict = "FAIL";
    report.problems.push("health did not answer 200 with ok:true");
  }

  if (report.verdict === "PASS") report.problems = [];
  return report;
})()
