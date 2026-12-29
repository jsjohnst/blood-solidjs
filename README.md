# blood-solidjs

[![Build](https://github.com/jsjohnst/blood-solidjs/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/jsjohnst/blood-solidjs/actions/workflows/build.yml)

**[Documentation](https://jsjohnst.github.io/blood-solidjs/)** | [API](https://jsjohnst.github.io/blood-solidjs/api/) | [Releases](https://github.com/jsjohnst/blood-solidjs/releases)

[SolidJS](https://solidjs.com) pages for [Blood](https://github.com/anomalyco/blood)'s own `http` server. Handlers in Blood name a Solid component and give it typed props. Pages are rendered on the server **inside the Blood process**, then Solid takes over in the browser.

```blood
@http.get(path: "/hello/{name}")
fn hello(name: str) -> http.Response {
    solid.page("Hello", HelloProps { name: name.clone() })
}
```

```tsx
// web/src/pages/Hello.tsx
export default function Hello(props: HelloProps) {
  return <h1>Hello {props.name}</h1>;
}
```

- **No Node.js in production.** The server script runs on [blood-web](https://github.com/adonm/blood-web)'s JavaScript engine, which is written in Blood. You need Node.js only to build.
- **No API to write for your own pages.** Links and forms ask the same routes for data, and Solid redraws only what changed.
- **Typed props.** TypeScript types come from your Blood structs.
- **Works without scripts.** Links and forms are real ones, so pages work before the scripts load.
- **No inline scripts**, so a `Content-Security-Policy` can refuse them.

> [!WARNING]
> **Experimental.** Blood is an early pre-alpha, and so is the engine that renders pages. This is an unofficial package, not affiliated with SolidJS or Blood.

## Add it to your project

Working with a coding agent? Point it at [AGENTS.md](AGENTS.md).

You need Blood 0.0.25, Clang 16+ and Node.js 22.12+. Keep the web app **beside** the Blood package, not in it: Blood refuses the symbolic links in `node_modules`.

```text
my-app/
  server/   package.blood, main.blood
  web/      package.json, vite.config.ts, src/pages/Hello.tsx
```

`server/package.blood`, followed by `blood pkg lock`:

```blood
Package {
    name: "app"
    entry: "app.main"
    toolchain: "0.0.25"
    deps: [
        Dep { name: "http", source: .Blood, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "log", source: .Blood, caps: [.Clock, .Env, .Fs, .Stdio] }
        Dep {
            name: "solid"
            source: .Git { url: "https://github.com/jsjohnst/blood-solidjs.git", tag: "v0.1.0", path: "solid" }
            caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]
        }
        Dep {
            name: "solid.ssr"
            source: .Git { url: "https://github.com/jsjohnst/blood-solidjs.git", tag: "v0.1.0", path: "solid/ssr" }
            caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler]
        }
    ]
    grants: [
        Grant { via: ["http", "schedule"], caps: [.Clock] }
        Grant { via: ["http", "tls"], caps: [.Fs] }
        Grant { via: ["http", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

These capabilities and grants are the ones Blood's `http` needs. This package adds none, and the JavaScript engine gets none.

In `web/`:

```sh
npm init -y && npm pkg set type=module
npm install solid-js @solidjs/web github:jsjohnst/blood-solidjs#v0.1.0
npm install -D vite @solidjs/vite-plugin typescript
```

```ts
// web/vite.config.ts
import bloodSolid from "blood-solidjs/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [bloodSolid()] });
```

For TypeScript, start from the example's [`tsconfig.json`](examples/todos/web/tsconfig.json), which sets the `jsx` options Solid needs.

There is no entry file and no `index.html`. Each file in `src/pages` is a page, and `src/layout.tsx` wraps them all if you have one.

## Use it

```blood
namespace app

@derive(std.Json, std.JsonSchema)
pub struct HelloProps { name: str }

@derive(http.Api)
pub service Web {
    @http.get(path: "/hello/{name}")
    fn hello(name: str) -> http.Response
}

pub layer Web.Live: Web {
    fn hello(name: str) -> http.Response { solid.page("Hello", HelloProps { name: name.clone() }) }
}

pub fn main() fails { solid.Bundle.Error, solid.ssr.Error, std.sys.IoError, http.RouteConflict } {
    provide { std.sys.Host, std.sys.Threads.Live, std.Log.Null, log.Stderr(log.Stderr.Config {}) } {
        let bundle = solid.Bundle.load("../web/dist")?
        let script = bundle.server_script()
        provide { Web.Live, Web.Http.App, solid.ssr.Embedded(script, solid.ssr.Options {}), solid.Site(bundle, solid.Options {}) } {
            http.serve(8080)?
        }
    }
}
```

Build the pages with `npx vite build` in `web/`, then start the server with `blood run` in `server/`. The first build takes a few minutes, because it compiles the JavaScript engine.

### In Blood

| | |
|---|---|
| `solid.page(component, props, status)` | Answers with a page. `"admin/Users"` is `src/pages/admin/Users.tsx` |
| `solid.redirect(url)` | `303`, for after a form |
| `solid.Bundle.load(dir)` | Reads what `vite build` made into memory |
| `solid.Bundle.dev(origin)` | Takes pages from Vite's development server instead |
| `solid.Site(bundle, options)` | The layer that finishes pages and serves the built files. List it after your app |
| `solid.ssr.Embedded(script, options)` | Renders pages in this process |
| `solid.Renderer.Browser` | Leaves rendering to the browser. Then you don't need `solid.ssr`, whose engine adds about 12 MB and most of the build time |
| `solid.Types` | Writes TypeScript types for your props |

`solid.ssr` needs `std.sys.Threads`, because it renders on a thread with a deep stack. `solid.Renderer` is a service with one function, so you can write a layer that renders some other way.

### In Solid

```tsx
import { enhance, Link, navigate, reload, submit, usePage, usePending } from "blood-solidjs";
```

| | |
|---|---|
| `<Link href="/about">` | A link that changes the page without loading the document again |
| `<form method="post" onSubmit={enhance}>` | The same for a form |
| `navigate(url)`, `reload()` | Go to a page, or ask for this one again |
| `submit(url, data, { method })` | Send JSON or a form from code. |
| `usePage()`, `usePending()` | The current page's name and address, and whether another is on its way |

Going to the same component with new props keeps its state, and list items with the same `id` keep their elements. All but `<Link>` resolve to whether the answer is now on screen, as another visit can take its place.

`submit` and `enhance` reject with a `ResponseError` when the answer is not a page, such as a `404`. The visitor sees nothing unless you catch it and show them.

For a page's title, use Solid's `useHead({ tag: "title", props: { children: "About" } })`.

### Types for your props

Give your server a command that writes them, at the top of the `provide` block in `main`:

```blood
if (std.sys.Env.arg(0) ?? "") == "types" {
    let types = solid.Types.new()
    types.add<HelloProps>("HelloProps")
    std.sys.write_text("../web/src/props.ts", types.text())?
    return
}
```

Run `blood run -- types` in `server/` after each change to the props, then import them with `import type { HelloProps } from "../props"`. `npx tsc --noEmit` in `web/` checks the pages against them.

### Develop with hot reload

Start `npx vite` in `web/`, and your server with `solid.Bundle.dev()` in place of `solid.Bundle.load(..)`. Open the **server's** address, not Vite's. Pages render in the browser only in this mode.

## See it in a real project

[bloodns](https://github.com/jsjohnst/bloodns) is a DNS server whose web interface is made with this package ([screenshots](https://jsjohnst.github.io/bloodns/)). Its [handlers](https://github.com/jsjohnst/bloodns/blob/main/admin/admin.blood) name [Solid pages](https://github.com/jsjohnst/bloodns/tree/main/web/src/pages) that keep themselves up to date, and the built files are part of the program, so it ships without a folder of them. It renders in the browser only, with `solid.Renderer.Browser`.

For rendering on the server, see the small [todos example](examples/todos) in this repository.

## Know before you build on it

- **Everything in the props reaches the browser.** Don't put secrets in them.
- **Check forms for CSRF yourself**, or use `SameSite` cookies.
- **Pages render in one go.** Data comes from the handler, through props. On the server, a component that waits for something else shows its `<Loading>` fallback.
- **State outside components is shared by all visitors** while rendering on the server, as in any Solid server.
- **The engine has no browser or Node.js APIs.** Use `onSettled` for what needs a `window`.
- **Some pages render in the browser instead**, with a warning in `std.Log`: those that throw, take more than `max_steps`, or nest components more than about 70 deep.
- **A trap in the engine ends the process**, as any trap in Blood does. Run the server under something that restarts it.
- **One page renders at a time.** A small one takes under a millisecond, but a slow one holds up the rest, and `max_steps` doesn't count time inside built-ins. Sorting 10,000 items took 6 seconds, so sort in Blood.
- **Allow a few hundred MB of memory.** The engine never frees text, so a new one replaces it after 64 MB of that (`max_text`).
- **A form with a file in it loads the next document in full**, because `enhance` leaves it to the browser.
- **Keep the hashes in the names of built files**, as Vite does by default. Browsers keep those files for a year.

## Prior art

[blood-inertia](https://github.com/logres-io/blood-inertia) does this for React, Vue and Svelte with [Inertia](https://inertiajs.com)'s protocol and a Node.js process, and its middleware shaped this package. [blood-solid-starter](https://github.com/benzend/blood-solid-starter) is a template for a Solid app on a JSON API.

## Work on it

```sh
npm install && npm run typecheck && npm test
blood check && blood lint && blood test

# The example, and the browser tests that drive it
(cd examples/todos/web && npm install && npm run build)
mkdir -p dist && blood build todos.main -o dist/todos
npx playwright install chromium && npm run test:e2e
```

`solid/` and `solid/ssr/` are the Blood packages, `js/` is the npm one, and one tag releases them together. Run the example with `./dist/todos` from the root of the repository. The website in `site/` is made from this file and the comments in the source: `cd site && npm install && npm run build`.

Every push to `main` updates the [`edge` build](https://github.com/jsjohnst/blood-solidjs/releases/tag/edge) and the website. One that changes only documentation leaves `edge` alone, and its pull request skips the Blood and browser tests. To release:

1. Set the version with `npm version 0.2.0 --no-git-tag-version`, in `solid/package.blood` and `solid/ssr/package.blood`, and in the install steps above.
2. In `CHANGELOG.md`, change the `Unreleased` heading to the version.
3. Check that they agree with `node scripts/release-notes.mjs v0.2.0`, which prints the notes.
4. Merge that, then tag it and push the tag: `git tag v0.2.0 && git push origin v0.2.0`.

## License

[MIT](LICENSE). `solid.ssr` depends on blood-web, which is under Apache-2.0.
