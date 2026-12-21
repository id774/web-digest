import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readManifest() {
  const text = await readFile(
    new URL("../manifest.json", import.meta.url),
    "utf8",
  );
  return JSON.parse(text);
}

async function readDetailedDesign() {
  return await readFile(
    new URL("../doc/DETAILED_DESIGN.md", import.meta.url),
    "utf8",
  );
}

test("the manifest is valid JSON carrying the v1.1.3 version", async () => {
  const manifest = await readManifest();
  assert.equal(manifest.version, "1.1.3");
});

test("Sakura's host permission stays required", async () => {
  const manifest = await readManifest();
  assert.deepEqual(manifest.host_permissions, [
    "https://api.ai.sakura.ad.jp/*",
  ]);
});

test("OpenAI's, Claude's and Kimi's host permissions are optional, and no other one exists", async () => {
  const manifest = await readManifest();
  assert.deepEqual(
    new Set(manifest.optional_host_permissions),
    new Set([
      "https://api.openai.com/*",
      "https://api.anthropic.com/*",
      "https://api.moonshot.ai/*",
    ]),
  );
  assert.equal(manifest.optional_host_permissions.length, 3);
});

test("no unrelated permission was added", async () => {
  const manifest = await readManifest();
  assert.deepEqual(
    new Set(manifest.permissions),
    new Set(["activeTab", "scripting", "storage", "sidePanel"]),
  );
});

test("doc/DETAILED_DESIGN.md's manifest example carries the same version as manifest.json", async () => {
  const manifest = await readManifest();
  const detailedDesign = await readDetailedDesign();

  assert.match(
    detailedDesign,
    new RegExp(`"version":\\s*"${manifest.version}"`),
    `doc/DETAILED_DESIGN.md's manifest example must say version ${manifest.version}`,
  );
  assert.doesNotMatch(
    detailedDesign,
    /"version":\s*"1\.1\.0"/,
    "doc/DETAILED_DESIGN.md must not still show the stale 1.1.0 manifest version",
  );
});

test("diagnostics add no permission, host, script, or dependency", async () => {
  const manifest = await readManifest();
  assert.equal(manifest.version, "1.1.3");
  assert.deepEqual(manifest.permissions, [
    "activeTab",
    "scripting",
    "storage",
    "sidePanel",
  ]);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.permissions.includes("unlimitedStorage"), false);
  const pkg = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test("doc/VERSIONS preserves the finalized release and records both maintenance changes", async () => {
  const versions = await readFile(
    new URL("../doc/VERSIONS", import.meta.url),
    "utf8",
  );
  const entries = versions.split("\n\n");
  const pending = entries[1];
  assert.match(pending, /^v1\.1\.3 \(Release Date: TBD\)\n-+\n/);
  const pendingBullets = pending.split("\n").filter((line) => line.startsWith("- "));
  assert.equal(pendingBullets.length, 4);
  assert.equal(
    pendingBullets[1],
    "- Sent the header Anthropic requires from a browser origin with each Claude",
  );
  assert.equal(
    pendingBullets[2],
    "- Gave each long-page chunk only the headings that enclose its start as its",
  );
  assert.equal(
    pendingBullets[3],
    "- Kept a failed state write from turning a concurrent side-panel state read",
  );
  for (const line of pending.split("\n")) assert.ok(line.length <= 80, line);
  const top = entries[2];
  assert.match(top, /^v1\.1\.2 \(2026-11-24\)\n-+\n/);
  const bullets = top.split("\n").filter((line) => line.startsWith("- "));
  assert.equal(bullets.length, 8);
  assert.match(bullets[0], /extension icon legibility/);
  assert.match(bullets[1], /up to three Highlights above a clearly separated full Summary/);
  assert.equal(
    bullets[2],
    "- Added optional, session-only diagnostics isolated by tab and run, without",
  );
  assert.match(
    top,
    /without\n  delaying summaries or recording page content or credentials\./,
  );
  assert.match(
    top,
    /and nested order\. Excluded hidden content and link-dense blocks and roots\./,
  );
  assert.match(bullets[4], /Preserved Unicode characters when dividing long pages/);
  assert.match(top, /Stopped following HTTP redirects from the selected AI provider/);
  assert.equal(
    bullets[6],
    "- Aborted pending provider requests on navigation, closure or tab replacement,",
  );
  assert.match(top, /without restoring an abandoned run's state or failure\./);
  assert.equal(
    bullets[7],
    "- Reduced repeated rendering work when partitioning long pages into chunks.",
  );
  for (const line of top.split("\n")) assert.ok(line.length <= 80, line);
});
