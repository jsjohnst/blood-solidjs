import { type Component, createRoot } from "solid-js";
import { hydrate, render, useHead } from "@solidjs/web";
import { findPage, type LayoutModule, type PageModule } from "./pages";
import { type PageData, Root } from "./root";
import { activate, Router } from "./router";

/** Shows the page the server sent. The Vite plugin writes the call. */
export async function start(app: { pages: Record<string, () => Promise<PageModule>>; dir: string; layout: LayoutModule }): Promise<void> {
  const load = async (name: string): Promise<Component<any>> => (await findPage(app.pages, app.dir, name)()).default;
  const element = document.getElementById("app")!;
  const data = document.getElementById("blood-solid-page")!;
  const first = JSON.parse(data.textContent!) as PageData;
  const router = new Router(first, await load(first.component), load);
  const root = () => <Root session={router} layout={app.layout.default} />;
  // First, so that the title of a page wins. Its own root, as the server has no part in it to hydrate.
  const { title } = data.dataset;
  if (title) createRoot(() => useHead({ tag: "title", props: { children: title } }));
  if (element.firstChild) {
    // What Solid's inline hydration script sets up. Here it needs no inline script, so a
    // Content-Security-Policy can refuse them all.
    (globalThis as any)._$HY ??= { events: [], completed: new WeakSet(), r: {}, fe() {} };
    hydrate(root, element);
  } else {
    render(root, element);
  }
  activate(router);
}
