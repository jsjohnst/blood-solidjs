import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import solid from "@solidjs/vite-plugin";

const CLIENT = "virtual:blood-solid/client";
const SSR = "virtual:blood-solid/ssr";

/** Builds Solid pages for the `solid` package in Blood. */
export default function bloodSolid(options = {}) {
  return [solid({ ...options.solid, ssr: true }), pagesPlugin(options)];
}

function pagesPlugin(options) {
  const pages = trimSlashes(options.pages ?? "src/pages");
  const layout = trimSlashes(options.layout ?? "src/layout.tsx");
  let root;
  let outDir;

  return {
    name: "blood-solid",
    // After `@solidjs/vite-plugin`, whose environments these settings build on.
    enforce: "post",

    config(config) {
      // Module names have no symbolic links in them.
      root = realpathSync(resolve(config.root ?? "."));
      outDir = resolve(root, config.build?.outDir ?? "dist");
      if (options.layout && !existsSync(join(root, layout))) throw new Error(`blood-solidjs: there is no layout at ${layout}`);
      if (config.base === "" || config.base?.startsWith(".")) {
        throw new Error("blood-solidjs: `base` must be a path such as \"/app/\" or a whole address, because pages have addresses of any depth");
      }
      const port = config.server?.port ?? 5173;
      return {
        // The Blood server answers with the documents, so Vite has none of its own.
        appType: "custom",
        // Pages come from another port, so the files they ask for need a whole address.
        server: { port, strictPort: true, origin: config.server?.origin ?? `http://localhost:${port}` },
        // These hold JSX, which has to go through Solid's compiler.
        optimizeDeps: { exclude: ["blood-solidjs"] },
        environments: {
          client: {
            build: { outDir: join(outDir, "client"), emptyOutDir: true, rollupOptions: { input: { client: CLIENT } } },
          },
          ssr: {
            resolve: { noExternal: true },
            // The engine has no `process`, and libraries read this one. Browser builds replace it too.
            define: { "process.env.NODE_ENV": JSON.stringify("production") },
            build: {
              outDir: join(outDir, "server"),
              emptyOutDir: true,
              copyPublicDir: false,
              ssr: true,
              rollupOptions: {
                input: { ssr: SSR },
                // One script with no imports, for an engine that has no modules to load them from.
                output: { format: "iife", name: "bloodSolid", entryFileNames: "ssr.js", codeSplitting: false },
              },
            },
          },
        },
        builder: {
          async buildApp(builder) {
            await builder.build(builder.environments.client);
            await builder.build(builder.environments.ssr);
          },
        },
      };
    },

    configResolved(config) {
      // Chunks set for the browser's build reach this one too, which makes a single file.
      const { output } = config.environments.ssr.build.rollupOptions;
      if (output && !Array.isArray(output)) delete output.manualChunks;
    },

    resolveId(id) {
      if (id === CLIENT || id === SSR) return `\0${id}`;
    },

    load(id) {
      if (id !== `\0${CLIENT}` && id !== `\0${SSR}`) return;
      const glob = JSON.stringify([`/${pages}/**/*.{tsx,jsx}`, `!/${pages}/**/*.{test,spec}.{tsx,jsx}`]);
      const layoutImport = existsSync(join(root, layout)) ? `import * as layout from ${JSON.stringify(`/${layout}`)};` : "const layout = {};";
      const dir = JSON.stringify(`/${pages}`);
      if (id === `\0${CLIENT}`) {
        return `import { start } from "blood-solidjs/client";\n${layoutImport}\nstart({ pages: import.meta.glob(${glob}), dir: ${dir}, layout });\n`;
      }
      return `import { createRenderer } from "blood-solidjs/ssr";\n${layoutImport}\nglobalThis.bloodSolidRender = createRenderer({ pages: import.meta.glob(${glob}, { eager: true }), dir: ${dir}, layout });\n`;
    },

    async writeBundle(_output, bundle) {
      if (this.environment.name !== "client") return;
      const { base, build } = this.environment.config;
      const manifest = describeBuild(bundle, id => pageName(id, root, pages), { base, assetsDir: build.assetsDir, oneStylesheet: !build.cssCodeSplit });
      await mkdir(outDir, { recursive: true });
      await writeFile(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    },
  };
}

/** What `solid.Bundle` in Blood reads: the files each page needs in its `<head>`. */
export function describeBuild(bundle, nameOf, { base = "/", assetsDir = "assets", oneStylesheet = false } = {}) {
  const chunks = new Map(Object.values(bundle).filter(file => file.type === "chunk").map(chunk => [chunk.fileName, chunk]));
  const entry = [...chunks.values()].find(chunk => chunk.isEntry);
  if (!entry) throw new Error("blood-solidjs: the build has no entry");
  const shared = filesOf(entry, chunks);
  // Then no chunk says which styles it needs.
  if (oneStylesheet) shared.styles.push(...Object.keys(bundle).filter(name => name.endsWith(".css") && !shared.styles.includes(name)));
  const pages = {};
  for (const chunk of chunks.values()) {
    // A bundler may put several small pages in one chunk.
    for (const id of chunk.moduleIds ?? []) {
      const name = nameOf(id);
      if (name === undefined) continue;
      const own = filesOf(chunk, chunks);
      pages[name] = {
        scripts: [],
        preloads: [chunk.fileName, ...own.preloads].filter(file => file !== entry.fileName && !shared.preloads.includes(file)).map(file => base + file),
        styles: own.styles.filter(file => !shared.styles.includes(file)).map(file => base + file),
      };
    }
  }
  const names = Object.keys(bundle).sort();
  const assets = assetsDir ? `${assetsDir}/` : "";
  return {
    version: createHash("sha256").update(names.join("\n")).digest("hex").slice(0, 16),
    // Files from another host are not the Blood server's to answer for.
    base: base.startsWith("/") && !base.startsWith("//") ? base : "/",
    assets,
    // Their names change with their contents. Files from the public folder are not among them.
    hashed: names.filter(name => name.startsWith(assets)),
    entry: { scripts: [base + entry.fileName], preloads: shared.preloads.map(file => base + file), styles: shared.styles.map(file => base + file) },
    pages: Object.fromEntries(Object.entries(pages).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

/** The scripts `chunk` imports, directly or not, and the styles of them all. */
function filesOf(chunk, chunks) {
  const seen = new Set([chunk.fileName]);
  const styles = new Set();
  for (const name of seen) {
    const next = chunks.get(name);
    if (!next) continue;
    for (const file of next.viteMetadata?.importedCss ?? []) styles.add(file);
    for (const file of next.imports) seen.add(file);
  }
  seen.delete(chunk.fileName);
  return { preloads: [...seen].filter(name => chunks.has(name)), styles: [...styles] };
}

/** `admin/Users` for `<root>/src/pages/admin/Users.tsx`. */
export function pageName(id, root, pages) {
  const path = relative(join(root, pages), id.split("?")[0]);
  if (path.startsWith("..") || isAbsolute(path) || !/\.[jt]sx$/.test(path)) return undefined;
  return path.split(sep).join("/").replace(/\.[jt]sx$/, "");
}

function trimSlashes(path) {
  return path.replace(/^\.?\/+|\/+$/g, "");
}
