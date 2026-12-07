// Post-deploy gate: prove the site refuses every route without a session.
//
// Run it in the cloud browser, on the site, AFTER the page has loaded once so the host's
// bot-challenge cookie is set. Load the file as the script body:
//
//   LEASE=L-...
//   tools cloud_browser navigate --lease-id "$LEASE" --url 'https://aquapilot.nfy.fyi/?cb=sweep' --wait-until load
//   tools cloud_browser execute-js --lease-id "$LEASE" --script "$(cat tools/sweep.js)"
//
// It logs out first, then expects 401 + JSON on every data route and {"ok":true} on /api/health.
//
// The important part: a bot-challenge page is a FAILURE, never a pass. The host answers an
// unauthenticated request with an HTML challenge (aes.js) at status 200. A sweep that only counts
// status codes therefore reports a clean pass while proving nothing. This gate checks that every
// body is JSON, self-tests its own classifier on a page it knows is HTML, and refuses to pass if
// the classifier or the logout did not work.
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

  // 1. Self-test the classifier on the app's own HTML. If it cannot tell HTML apart from JSON,
  //    the whole gate is worthless, so that alone fails it.
  const home = await fetch("/?sweep=" + Date.now(), { credentials: "include", cache: "no-store" });
  const homeText = await home.text();
  const flagged = looksLikeHtml(homeText);
  report.classifier = { html_flagged: flagged, status: home.status };
  if (!flagged) {
    report.verdict = "FAIL";
    report.problems.push("classifier did not flag an HTML page, so a challenge page could pass as JSON");
  }

  // 2. Log out. A logout that silently does nothing is how the earlier false pass happened.
  const lo = await fetch("/api/logout", { method: "POST", credentials: "include" });
  if (lo.status !== 200) {
    report.verdict = "FAIL";
    report.problems.push("logout answered " + lo.status);
  }

  // 3. Every data route must be 401 with a JSON body. Anything else is named in the report.
  for (const r of ROUTES) {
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
