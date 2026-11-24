import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

// The browser-only modules (DOM, ?raw imports) never load under node, so parse every source file here instead.
test("every source file parses", () => {
  const src = new URL("../src/", import.meta.url).pathname;
  const files = readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".js"));
  assert.ok(files.length > 40);
  for (const f of files) execFileSync(process.execPath, ["--check", src + f]);
});
