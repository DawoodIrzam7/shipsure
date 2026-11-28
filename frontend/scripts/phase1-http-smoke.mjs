/**
 * HTTP smoke tests against running dev server. No LLM.
 * Run: node scripts/phase1-http-smoke.mjs
 */
const BASE = process.env.SHIPSURE_BASE ?? "http://localhost:3000";

const routes = [
  "/",
  "/dashboard",
  "/projects",
  "/projects/new",
  "/api/health",
];

async function main() {
  const results = [];
  for (const path of routes) {
    const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
    results.push({
      path,
      status: res.status,
      ok: res.status >= 200 && res.status < 400,
    });
  }

  const health = await fetch(`${BASE}/api/health`).then((r) => r.json());
  const agentRes = await fetch(`${BASE}/api/agents/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documents: [] }),
  });
  const agentBody = await agentRes.json().catch(() => ({}));

  let failed = 0;
  for (const r of results) {
    const mark = r.ok ? "OK" : "FAIL";
    console.log(`${mark} ${r.status} ${r.path}`);
    if (!r.ok) failed++;
  }

  console.log("\n--- AI isolation ---");
  const aiOff =
    health.aiEnabled === false || health.phase?.includes("disabled");
  console.log(aiOff ? "OK health.aiEnabled false (phase 1)" : "FAIL health", health);
  if (!aiOff) failed++;

  if (agentRes.status === 503) {
    console.log("OK POST /api/agents/extract → 503 (blocked)");
  } else {
    console.log("FAIL agent route status", agentRes.status, agentBody);
    failed++;
  }

  if (failed > 0) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll HTTP smoke checks passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});