/**
 * Phase 1 automated checks (no network / no LLM).
 * Run: node scripts/phase1-check.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const envExample = fs.readFileSync(path.join(frontendRoot, ".env.example"), "utf8");
assert.match(envExample, /AI_ENABLED=false/);
assert.doesNotMatch(envExample, /LITELLM_API_KEY=sk-/);

const constants = fs.readFileSync(
  path.join(frontendRoot, "lib", "constants.ts"),
  "utf8"
);
for (const key of [
  "shipsure:projects",
  "shipsure:project:",
  "shipsure:analysis:",
  "shipsure:history:",
  "shipsure:preferences",
]) {
  assert.ok(constants.includes(key), `missing storage key ${key}`);
}

console.log("Phase 1 static checks passed.");