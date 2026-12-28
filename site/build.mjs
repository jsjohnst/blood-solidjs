// Builds the documentation site into site/dist. All of its text comes from the README and from the
// comments in the source, so there is nothing here to keep up to date.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { Marked } from "marked";
import { bloodApi, solidApi } from "./api.mjs";
import { escape, highlight } from "./highlight.mjs";

const REPO = "https://github.com/jsjohnst/blood-solidjs";
const root = new URL("../", import.meta.url);
const out = new URL("dist/", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

const slug = text => text.toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-");
const plain = text => text.replace(/[`*]/g, "");

const marked = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      const id = slug(plain(text));
      return `<h${depth} id="${id}"><a href="#${id}">${this.parser.parseInline(tokens)}</a></h${depth}>\n`;
    },
    code: ({ text, lang }) => `<pre tabindex="0"><code>${highlight(text, lang)}</code></pre>\n`,
    link({ href, tokens }) {
      // The README's links to files are relative to the repository.
      const url = /^(https?:|#)/.test(href) ? href : `${REPO}/blob/main/${href}`;
      return `<a href="${escape(url)}">${this.parser.parseInline(tokens)}</a>`;
    },
    table(token) {
      const row = cells => `<tr>${cells.map(cell => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join("")}</tr>`;
      const head = token.header.some(cell => cell.text) ? `<thead>${row(token.header).replaceAll("td>", "th>")}</thead>` : "";
      return `<div class="table" tabindex="0"><table>${head}<tbody>${token.rows.map(row).join("")}</tbody></table></div>\n`;
    },
  },
});

function page({ title, path, body }) {
  const up = path === "index.html" ? "" : "../";
  const nav = [["Guide", `${up || "./"}#add-it-to-your-project`], ["API", `${up}api/`], ["GitHub", REPO]];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="SolidJS pages for Blood's own http server, rendered inside the Blood process.">
<link rel="icon" href="${up}icon.svg">
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="bar"><a class="name" href="${up || "./"}">blood-solidjs</a><nav>${nav.map(([name, url]) => `<a href="${url}">${name}</a>`).join("")}</nav></header>
${body}
<footer>Released under the <a href="${REPO}/blob/main/LICENSE">MIT License</a>. An unofficial package, not affiliated with SolidJS or Blood.</footer>
</body>
</html>
`;
}

const toc = entries => `<nav class="toc" aria-label="On this page"><ul>${entries.map(([id, name, sub]) => `<li${sub ? ' class="sub"' : ""}><a href="#${id}">${escape(name)}</a></li>`).join("")}</ul></nav>`;

/** The README, with its introduction laid out as the top of the page. */
async function guide() {
  const tokens = marked.lexer(await read("README.md"));
  const start = tokens.findIndex(token => token.type === "heading" && token.depth === 2);
  const intro = tokens.slice(0, start);
  const rest = tokens.slice(start);
  const find = (type, index = 0) => {
    const token = intro.filter(token => token.type === type)[index];
    if (!token) throw new Error(`the introduction of README.md has no ${type} ${index + 1}`);
    return token;
  };
  // Badges are for GitHub.
  const lede = intro.find(token => token.type === "paragraph" && !/^(\[!\[|\*\*\[Documentation)/.test(token.text));
  const render = token => marked.parser(Object.assign([token], { links: tokens.links }));
  const [handler, component] = [find("code", 0), find("code", 1)];
  const notice = find("blockquote").text.replace(/^\[!\w+\]\s*/, "");
  const headings = rest.filter(token => token.type === "heading" && token.depth <= 3);
  const body = `<main id="content">
<section class="top">
<h1>SolidJS pages, straight from a Blood handler</h1>
<div class="lede">${render(lede)}</div>
</section>
<section class="halves" aria-label="Example">
<figure class="blood"><figcaption>The handler, in Blood</figcaption><pre tabindex="0"><code>${highlight(handler.text, handler.lang)}</code></pre></figure>
<figure class="solid"><figcaption>The page, in Solid</figcaption><pre tabindex="0"><code>${highlight(component.text.replace(/^\/\/.*\n/, ""), component.lang)}</code></pre></figure>
</section>
<section class="result"><p>Ask for <code>/hello/Ada</code> and this is in the first response, before any script has loaded:</p><pre tabindex="0"><code>${highlight('<div id="app"><h1 _hk=011>Hello <!--$-->Ada<!--/--></h1></div>', "tsx")}</code></pre></section>
<section class="points">${render(find("list"))}<div class="notice">${marked.parse(notice)}</div></section>
<div class="doc">${toc(headings.map(token => [slug(plain(token.text)), plain(token.text), token.depth === 3]))}<article>${marked.parser(Object.assign(rest, { links: tokens.links }))}</article></div>
</main>`;
  return page({ title: "blood-solidjs: SolidJS pages for Blood", path: "index.html", body });
}

async function api() {
  const parts = [
    ["solid", "solid", await bloodApi(["solid/page.blood", "solid/bundle.blood", "solid/site.blood", "solid/types.blood"].map(read), "solid")],
    ["solid.ssr", "solid-ssr", await bloodApi([read("solid/ssr/ssr.blood")], "solid.ssr")],
    ["blood-solidjs (npm)", "npm", await solidApi(read, "js/index.ts")],
  ];
  const plugin = await read("js/vite.d.ts");
  parts.push(["blood-solidjs/vite", "vite", [{ name: "bloodSolid", doc: "The Vite plugin.", code: plugin.trim(), lang: "ts" }]]);
  const ids = new Map(parts.flatMap(([, prefix, items]) => items.map(item => [`${prefix}/${item.name}`, `${prefix}-${slug(item.name.replaceAll(".", "-"))}`])));
  // `[[Site]]` names an item of the same part, and `[[solid.Bundle.load]]` one of another.
  const linked = (doc, prefix) =>
    doc.replace(/\[\[([\w.]+)\]\]/g, (_, name) => {
      if (/^(std|http)\./.test(name)) return `\`${name}\``;
      const id = ids.get(`${prefix}/${name}`) ?? ids.get(`solid/${name.replace(/^solid\./, "")}`);
      if (!id) throw new Error(`a comment links to ${name}, which is not in the API`);
      return `[\`${name}\`](#${id})`;
    });
  const sections = parts.map(([name, prefix, items]) => {
    if (!items.length) throw new Error(`${name} has no API`);
    return `<h2 id="${prefix}">${name}</h2>${items
      .map(item => {
        const id = ids.get(`${prefix}/${item.name}`);
        return `<section class="item" id="${id}"><h3><a href="#${id}">${escape(item.name)}</a></h3><pre tabindex="0"><code>${highlight(item.code, item.lang)}</code></pre>${marked.parse(linked(item.doc, prefix))}</section>`;
      })
      .join("")}`;
  });
  const entries = parts.flatMap(([name, prefix, items]) => [[prefix, name, false], ...items.map(item => [ids.get(`${prefix}/${item.name}`), item.name, true])]);
  return page({ title: "API of blood-solidjs", path: "api/index.html", body: `<main id="content"><section class="top small"><h1>API</h1></section><div class="doc">${toc(entries)}<article>${sections.join("")}</article></div></main>` });
}

/** Every `#fragment` on a page has to be there. */
function checkLinks(name, html) {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]));
  for (const [, id] of html.matchAll(/href="(?:\.\/)?#([^"]+)"/g)) if (!ids.has(id)) throw new Error(`${name} links to #${id}, which is not there`);
}

const pages = { "index.html": await guide(), "api/index.html": await api() };
await rm(out, { recursive: true, force: true });
await mkdir(new URL("api/", out), { recursive: true });
for (const [name, html] of Object.entries(pages)) {
  checkLinks(name, html);
  await writeFile(new URL(name, out), html);
}
for (const file of ["style.css", "icon.svg"]) await cp(new URL(file, import.meta.url), new URL(file, out));
// Where agents look for a site's guide to itself.
await cp(new URL("AGENTS.md", root), new URL("llms.txt", out));
for (const [font, file] of [["archivo", "archivo-latin-standard-normal"], ["jetbrains-mono", "jetbrains-mono-latin-wght-normal"]]) {
  await cp(new URL(`node_modules/@fontsource-variable/${font}/files/${file}.woff2`, import.meta.url), new URL(`${font}.woff2`, out));
}
console.log(`built ${Object.keys(pages).join(" and ")} in site/dist`);
