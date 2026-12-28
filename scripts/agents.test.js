import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const agents = readFileSync(new URL("AGENTS.md", root), "utf8");

test("AGENTS.md names only files that are here", () => {
  const paths = [...agents.matchAll(/`((?:solid|js|examples|e2e|site|\.github)\/[\w./-]*)`/g)].map(match => match[1]);
  assert.ok(paths.length > 10);
  assert.deepEqual(paths.filter(path => !existsSync(new URL(path, root))), []);
});

test("AGENTS.md names only parts of the README that are there", () => {
  const readme = readFileSync(new URL("README.md", root), "utf8");
  const parts = [...agents.matchAll(/`README\.md`, ("[^"]+"(?: and "[^"]+")*)/g)].flatMap(match => [...match[1].matchAll(/"([^"]+)"/g)].map(part => part[1]));
  assert.ok(parts.length > 2);
  assert.deepEqual(parts.filter(part => !readme.includes(`\n## ${part}\n`)), []);
});
