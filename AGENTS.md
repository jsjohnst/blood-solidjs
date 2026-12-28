# blood-solidjs for coding agents

SolidJS 2 pages for apps written in [Blood](https://github.com/anomalyco/blood), served by Blood's own `http` package. A handler answers with `solid.page("Hello", props)`, the page is rendered to HTML inside the Blood process, and Solid takes over in the browser.

- **Adding it to an app?** Read the next part, up to "When something fails".
- **Changing this repository?** Go to "Work on this repository".

Paths here are in <https://github.com/jsjohnst/blood-solidjs>. The npm package has only `js/`, `README.md` and this file.

## Don't write either language from memory

- **Blood** is a pre-alpha language that changes with each version, and is likely newer than your training. Run `blood guide`, `blood guide list` and `blood guide std`. Look up any item with `blood show --docs NAME` or `blood map --sig 'http.*'`.
- **Solid is version 2**, which differs from 1.x. Read `node_modules/solid-js/CHEATSHEET.md` before you write a component. Among others: `onMount` is `onSettled`, `<Suspense>` is `<Loading>`, `classList` is `class={{ .. }}`, `mergeProps` is `merge`, `splitProps` is `omit`, `createEffect` takes two functions, `createResource` is gone, and DOM types come from `@solidjs/web`.
- As in Solid 1, don't destructure `props`: that stops them from updating.

## Where to look

| You need | Look in |
|---|---|
| The exact `package.blood`, npm commands, Vite config and `main` | `README.md`, "Add it to your project" and "Use it". Copy them, then change names |
| Every public item with its signature | <https://jsjohnst.github.io/blood-solidjs/api/>, or in the source: `solid/*.blood`, `solid/ssr/ssr.blood`, `js/index.ts`, `js/vite.d.ts` |
| A whole working app: routes, forms, validation, typed props, layout | `examples/todos/server/todos.blood`, `examples/todos/server/main.blood`, `examples/todos/web/`. It is part of this repository, so take its `package.blood`, its paths and its npm version of `blood-solidjs` from the README instead |
| How to test handlers without a browser | `examples/todos/server/todos_tests.blood` |
| Limits to design around | `README.md`, "Know before you build on it" |
| Versions and what changed | `CHANGELOG.md` |

## Add it to an app

It has two halves, and both are needed at the **same version**: the Blood packages `solid` and `solid.ssr`, and the npm package `blood-solidjs`. The npm half is installed from GitHub and is not in the npm registry.

1. Put the web app **beside** the Blood package (`server/` and `web/`), never inside it.
2. In `server/package.blood`, add the dependencies **and the grants** from the README. Run `blood pkg lock`.
3. In `web/`, run the npm commands from the README and add its `vite.config.ts`. Copy `examples/todos/web/tsconfig.json`: Solid needs its `jsx` and `jsxImportSource`. Don't write an `index.html` or an entry script, because the plugin makes them.
4. Write a page as the default export of `web/src/pages/Name.tsx`. A handler names it by its path there without the extension: `"Name"` or `"admin/Users"`. `web/src/layout.tsx`, if there is one, wraps every page.
5. Give the props a struct with `@derive(std.Json, std.JsonSchema)`, and generate its TypeScript type instead of writing it by hand: add the `types` command from the README, "Types for your props". Run `blood run -- types` before you check or build pages that import `../props`, and again after each change to a props struct.
6. In `main`, provide the layers in this order: `std.sys.Host`, `std.sys.Threads.Live` and a log first. Then your app, `solid.ssr.Embedded(..)`, and `solid.Site(..)` last.
7. Check with `npx tsc --noEmit` and build with `npx vite build` in `web/`, then `blood run` in `server/`. The first Blood build takes minutes, because it compiles a JavaScript engine. It has not hung.

Then check it. `PATH_` is a route of yours that answers with a page:

```sh
# Rendered on the server: there is markup inside the element, not `<div id="app"></div>`.
curl -s localhost:8080/PATH_ | grep -o '<div id="app">.\{80\}'
# What the browser gets when it follows a link: JSON with component, props, url and version.
curl -s -H 'X-Blood-Solid: true' localhost:8080/PATH_
```

## Patterns

- **Load data in the handler** and pass it as props. Don't add a JSON API for your own pages, and don't fetch in a component for the first render: the server sends only its `<Loading>` fallback.
- **Change data with a form**: `<form method="post" action="/todos" onSubmit={enhance}>`. The handler answers with `solid.redirect(url)` when it worked. When it didn't, it answers with the same page, an error in its props, and status `422`.
- **Link with `<Link href>`** from `blood-solidjs`, not `@solidjs/router`. Routes are only in Blood.
- **Give list items an `id`** in their props, so that their elements and state are kept when the list changes.
- **Set a title** with `useHead` from `@solidjs/web`, and a default one in `solid.Options`.
- **Use `window`, `document` and storage only in `onSettled` or event handlers.** The server has none, nor any Node.js API.
- **Keep per-visitor state inside components.** On the server, a signal or store at the top of a module is shared by all visitors.
- **Everything in the props reaches the browser.** Never pass a whole database row that has secrets in it.
- **Protect forms from CSRF yourself.** This package doesn't.

## When something fails

| What you see | What to do |
|---|---|
| `needs blood pkg lock` | Run `blood pkg lock` in the Blood package |
| `exceeds its package.blood edge` or `authority approval required` | Add the `Grant` lines from the README to your own `package.blood` |
| `is a symbolic link, and a load reads only a package's own regular files` | `node_modules` is inside the Blood package. Move the web app beside it |
| ``layer `solid.ssr.Embedded` needs `std.sys.Threads` `` | Add `std.sys.Threads.Live` to the outer `provide` |
| `solid.Bundle.Error` at start | There is no build at the path given to `Bundle.load`, which is relative to where you start the server. Run `npx vite build`, or the two halves have different versions |
| `<div id="app"></div>` is empty, but the page works in a browser | It failed to render on the server. The cause is in the log as `a page did not render on the server`. With `Bundle.dev()` it is normal |
| The browser console reports a hydration mismatch | The component renders something different on the server: a time, a random number, or a check for `window` |
| `Cannot follow a redirect to ..` or a `ResponseError` | The handler answered a form with something that is not a page or a redirect to `http(s)` |
| The browser shows old pages after a build | The server reads the build once. Restart it |

## Work on this repository

| Path | What it is |
|---|---|
| `solid/` | Blood package `solid`: `page.blood` (answers), `bundle.blood` (built files), `site.blood` (the document and headers), `types.blood` (TypeScript) |
| `solid/ssr/` | Blood package `solid.ssr`: runs the server script on blood-web's engine |
| `js/` | npm package: `vite.js` (plugin), `router.ts` (navigation and forms), `root.tsx`, `client.tsx`, `ssr.tsx` |
| `examples/todos/` | The example, which the browser tests drive |
| `e2e/` | Playwright tests |
| `site/` | Makes the website from `README.md` and the comments in the source |
| `.github/workflows/` | `ci.yml` (checks), `build.yml` (`edge` and releases), `website.yml` |

The commands are in `README.md`, "Work on it". Before you call a change done:

- Run `npm run typecheck`, `npm test`, `blood check`, `blood lint` and `blood test`, one `blood` command at a time. After a change to `js/`, `solid/` or the example, rebuild both halves of the example and run `npm run test:e2e`: it tests what was built last.
- `blood test solid/site_tests.blood` takes seconds. `solid/ssr` and the example take minutes.
- Add a test that fails without your change.

Keep these true:

- **The halves agree.** `js/vite.js` writes `manifest.json` and `solid/bundle.blood` reads it. The header names in `solid/page.blood` and `js/router.ts` match. The JSON in `finish_page` is `PageData` in `js/root.tsx`.
- **`Root` in `js/root.tsx` renders the same tree on both sides.** Hydration depends on it.
- **No inline script that runs.** A strict `Content-Security-Policy` has to work.
- **Props are untrusted text.** No prop may choose the component, and `<` stays escaped in the document.
- **Rendering stays on its own thread with a deep stack** in `solid/ssr/ssr.blood`. Without it, nested components overflow the stack and end the process.
- **`props.ts` is generated.** Run `./dist/todos types`, and don't edit it.
- **Public items have a comment.** The API page is made from it.

Commits have a short subject in the imperative and a body that says why.
