/**
 * Smoke-test key Next.js pages while dev server is running (no Playwright).
 * Usage: node scripts/phase1-smoke-routes.mjs [--base=http://localhost:3000]
 */
const baseArg = process.argv.find((a) => a.startsWith("--base="));
const base = (baseArg?.split("=")[1] ?? "http://localhost:3000").replace(/\/$/, "");

const routes = [
  "/",
  "/dashboard",
  "/projects",
  "/projects/new",
];

const failures = [];
for (const route of routes) {
  const url = `${base}${route}`;
  try {
    const res = await fetch(url, { redirect: "follow" });
    const html = await res.text();
    if (res.status >= 500) {
      failures.push(`${route}: HTTP ${res.status}`);
      continue;
    }
    if (/Application error|Unhandled Runtime Error/i.test(html)) {
      failures.push(`${route}: error page in HTML`);
      continue;
    }
    console.log(`✓ ${route} → ${res.status}`);
  } catch (e) {
    failures.push(`${route}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

if (failures.length) {
  console.error("Smoke failures:", failures);
  process.exit(1);
}
console.log("Route smoke checks passed.");