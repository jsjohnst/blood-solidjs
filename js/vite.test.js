import assert from "node:assert/strict";
import { test } from "node:test";
import { describeBuild, pageName } from "./vite.js";

const chunk = (fileName, extra = {}) => ({ type: "chunk", fileName, isEntry: false, imports: [], moduleIds: [], ...extra });
const css = (...files) => ({ viteMetadata: { importedCss: new Set(files) } });
const nameOf = id => pageName(id, "/app", "src/pages");
const bundleOf = (...files) => Object.fromEntries(files.map(file => [file.fileName, file]));

test("each page lists what it needs beyond the entry", () => {
  const bundle = bundleOf(
    chunk("assets/client.js", { isEntry: true, imports: ["assets/solid.js"], ...css("assets/app.css") }),
    chunk("assets/solid.js"),
    chunk("assets/date.js", { imports: ["assets/solid.js"], ...css("assets/date.css") }),
    chunk("assets/Users.js", { moduleIds: ["/app/src/pages/admin/Users.tsx"], imports: ["assets/date.js", "assets/client.js"] }),
    { type: "asset", fileName: "assets/app.css" },
  );
  const { entry, pages } = describeBuild(bundle, nameOf);
  assert.deepEqual(entry, { scripts: ["/assets/client.js"], preloads: ["/assets/solid.js"], styles: ["/assets/app.css"] });
  assert.deepEqual(pages, {
    "admin/Users": { scripts: [], preloads: ["/assets/Users.js", "/assets/date.js"], styles: ["/assets/date.css"] },
  });
});

test("a base is in the addresses, and only built files count as hashed", () => {
  const bundle = bundleOf(chunk("assets/client.js", { isEntry: true }), { type: "asset", fileName: "assets/style.css" });
  const own = describeBuild(bundle, nameOf, { base: "/app/", oneStylesheet: true });
  assert.deepEqual([own.base, own.assets, own.hashed], ["/app/", "assets/", ["assets/client.js", "assets/style.css"]]);
  assert.deepEqual(own.entry, { scripts: ["/app/assets/client.js"], preloads: [], styles: ["/app/assets/style.css"] });
  const cdn = describeBuild(bundle, nameOf, { base: "https://cdn.example/" });
  assert.equal(cdn.base, "/");
  assert.deepEqual(cdn.entry.scripts, ["https://cdn.example/assets/client.js"]);
});

test("the version changes with the files and not with their order", () => {
  const entry = chunk("assets/client-1.js", { isEntry: true });
  const version = (...files) => describeBuild(bundleOf(...files), nameOf).version;
  assert.equal(version(entry, chunk("a.js")), version(chunk("a.js"), entry));
  assert.notEqual(version(entry, chunk("a.js")), version(entry, chunk("b.js")));
});

test("only components under the pages folder are pages", () => {
  assert.equal(nameOf("/app/src/pages/Todos.tsx"), "Todos");
  assert.equal(nameOf("/app/src/pages/admin/Users.jsx?x"), "admin/Users");
  assert.equal(nameOf("/app/src/pages/names.ts"), undefined);
  assert.equal(nameOf("/app/src/layout.tsx"), undefined);
  assert.equal(nameOf("/app/src/pages-old/Todos.tsx"), undefined);
});
