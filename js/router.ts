import type { Component } from "solid-js";
import { createSignal, createStore, flush, reconcile } from "solid-js";
import type { PageData, PageInfo, Session, View } from "./root";

const HEADER = "X-Blood-Solid";
const LOCATION = "X-Blood-Solid-Location";

export interface NavigateOptions {
  /** Replaces the current history entry instead of adding one. */
  replace?: boolean;
  /** Stays where the page is scrolled to. */
  keepScroll?: boolean;
}

export interface SubmitOptions extends NavigateOptions {
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
}

/** The server answered a submission with something other than a page or a redirect. */
export class ResponseError extends Error {
  readonly response: Response;
  constructor(response: Response) {
    super(`The server answered ${response.status} without a page`);
    this.name = "ResponseError";
    this.response = response;
  }
}

type Load = (name: string) => Promise<Component<any>>;
type Scroll = [number, number];

interface VisitOptions {
  /** `restore` is for an entry the browser has already gone to. */
  history: "push" | "replace" | "restore";
  scroll?: Scroll;
  /** `same` keeps it unless the path changes, as after a form. */
  keepScroll?: boolean | "same";
  method?: string;
  body?: string;
  type?: string;
  /** How many redirects led here. */
  hops?: number;
  /** Nobody asked for this visit, so it never loads a document: that would cancel one on its way. */
  quiet?: boolean;
}

/** The one page this tab shows, and how it gets the next. */
export class Router implements Session {
  readonly view: Session["view"];
  readonly info: Session["info"];
  readonly pending: Session["pending"];
  readonly #setView: (view: View) => void;
  readonly #setInfo: (info: PageInfo) => void;
  readonly #setPending: (pending: boolean) => void;
  readonly #load: Load;
  readonly #version: string;
  #current: { view: View; update: (props: object) => void };
  /** The path and query of the page on screen. The address bar can be ahead of it. */
  #shown = pathOf(location);
  #visit: { abort?: AbortController } | undefined;
  #scrollTimer: ReturnType<typeof setTimeout> | undefined;
  /** Called when no visit is under way. */
  #waiting: (() => void)[] = [];

  constructor(first: PageData, component: Component<any>, load: Load) {
    this.#load = load;
    this.#version = first.version;
    this.#current = createView(first, component);
    const [view, setView] = createSignal(this.#current.view);
    const [info, setInfo] = createSignal<PageInfo>({ component: first.component, url: first.url });
    const [pending, setPending] = createSignal(false);
    this.view = view;
    this.info = info;
    this.pending = pending;
    this.#setView = next => void setView(() => next);
    this.#setInfo = next => void setInfo(() => next);
    this.#setPending = next => void setPending(next);
  }

  /** Follows the browser's back and forward buttons, and remembers where each entry was scrolled to. */
  listen(): void {
    // The browser would restore a position before the page it belongs to is there.
    history.scrollRestoration = "manual";
    const before = savedScroll(history.state);
    if (before) scrollTo(...before);
    addEventListener("scroll", () => {
      clearTimeout(this.#scrollTimer);
      this.#scrollTimer = setTimeout(() => this.#saveScroll(), 150);
    });
    addEventListener("pagehide", () => this.#saveScroll());
    addEventListener("popstate", event => {
      clearTimeout(this.#scrollTimer);
      const scroll = savedScroll(event.state);
      if (pathOf(location) === this.#shown) {
        // Only the `#fragment` differs, but a visit to somewhere else may be under way.
        this.#supersede();
        this.#settle();
        if (scroll) scrollTo(...scroll);
        else scrollToTarget(location.hash);
      } else {
        void this.visit(new URL(location.href), { history: "restore", scroll });
      }
    });
  }

  /** Whether the answer is now on screen. Another visit may have taken its place. */
  async visit(url: URL, options: VisitOptions): Promise<boolean> {
    const reads = options.method === undefined;
    if (url.origin !== location.origin) {
      if (!reads) throw new TypeError(`Cannot submit to another site: ${url.origin}`);
      if (!options.quiet) location.assign(url);
      return false;
    }
    this.#supersede();
    // A submission always runs to its end: the server may have acted on it.
    const visit = { abort: reads ? new AbortController() : undefined };
    this.#visit = visit;
    this.#setPending(true);
    try {
      const headers: Record<string, string> = { Accept: "application/json, text/html", [HEADER]: "true" };
      if (options.type) headers["Content-Type"] = options.type;
      let response: Response;
      try {
        response = await fetch(url, { method: options.method ?? "GET", body: options.body, headers, signal: visit.abort?.signal });
      } catch (error) {
        if (!reads) throw error;
        // Offline, or sent to another site. A full load shows the visitor which.
        if (this.#visit === visit && !options.quiet) loadDocument(url);
        return false;
      }
      const target = response.headers.get(LOCATION);
      if (target !== null) {
        const next = new URL(target, url);
        // A browser follows no other redirects either: `javascript:` would run as this page's script.
        if (next.protocol !== "http:" && next.protocol !== "https:") throw new TypeError(`Cannot follow a redirect to ${next.protocol}`);
        // The visit that came after a submission may show how things were before it.
        if (this.#visit !== visit) return reads ? false : await this.#refresh();
        if (reads && !next.hash) next.hash = url.hash;
        const { keepScroll, scroll, history, quiet, hops = 0 } = options;
        // The browser has an error page for redirects that never end.
        if (hops === 20) {
          if (!quiet) loadDocument(next);
          return false;
        }
        return await this.visit(next, { keepScroll, scroll, history, quiet, hops: hops + 1 });
      }
      const landed = new URL(response.url);
      if (response.headers.get(HEADER) !== "true") {
        if (!reads && !response.redirected) throw new ResponseError(response);
        if (this.#visit === visit && !options.quiet) loadDocument(reads ? url : landed);
        return false;
      }
      const page = (await response.json()) as PageData;
      if (this.#visit !== visit) return false;
      // A refused form is shown at the address it was sent from.
      const stays = !reads && !response.redirected;
      if (page.version !== this.#version) {
        // The server has a newer build, whose pages these scripts may not know.
        if (!options.quiet) loadDocument(stays ? new URL(location.href) : landed);
        return false;
      }
      const component = await this.#load(page.component);
      if (this.#visit !== visit) return false;
      if (!landed.hash) landed.hash = url.hash;
      const samePath = landed.pathname === pathnameOf(this.#shown);
      if (!stays) this.#record(landed, options.history);
      this.#show(page, component, stays ? this.info().url : page.url);
      if (options.scroll) scrollTo(...options.scroll);
      else if (!stays && !(options.keepScroll === true || (options.keepScroll === "same" && samePath))) scrollToTarget(landed.hash);
      return true;
    } catch (error) {
      if (reads && this.#visit !== visit) return false;
      throw error;
    } finally {
      if (this.#visit === visit) this.#settle();
    }
  }

  async #refresh(): Promise<boolean> {
    while (this.#visit) await new Promise<void>(done => this.#waiting.push(done));
    return this.visit(new URL(location.href), { history: "replace", keepScroll: true, quiet: true });
  }

  #settle(): void {
    this.#visit = undefined;
    this.#setPending(false);
    for (const done of this.#waiting.splice(0)) done();
  }

  #supersede(): void {
    this.#visit?.abort?.abort();
  }

  #saveScroll(): void {
    clearTimeout(this.#scrollTimer);
    // After Back, the entry is already the next page's while this one is still on screen.
    if (pathOf(location) === this.#shown) history.replaceState({ ...history.state, scroll: [scrollX, scrollY] }, "");
  }

  #record(url: URL, how: VisitOptions["history"]): void {
    // Like the browser, going to the page already shown adds no entry.
    if (how === "push" && pathOf(url) + url.hash !== pathOf(location) + location.hash) {
      this.#saveScroll();
      history.pushState({}, "", url);
    } else {
      history.replaceState(history.state, "", url);
    }
    this.#shown = pathOf(url);
  }

  #show(page: PageData, component: Component<any>, url: string): void {
    const { view } = this.#current;
    if (view.name === page.component && view.component === component) {
      this.#current.update(page.props);
    } else {
      this.#current = createView(page, component);
      this.#setView(this.#current.view);
    }
    this.#setInfo({ component: page.component, url });
    // On screen before the scroll position is set.
    flush();
  }
}

function pathOf(url: URL | Location): string {
  return url.pathname + url.search;
}

function pathnameOf(path: string): string {
  return path.split("?", 1)[0]!;
}

function savedScroll(state: unknown): Scroll | undefined {
  return (state as { scroll?: Scroll } | null)?.scroll;
}

/** Loads the document at `url`, also when only a `#fragment` tells it from the current one. */
function loadDocument(url: URL): void {
  if (pathOf(url) !== pathOf(location)) return location.assign(url);
  history.replaceState(history.state, "", url);
  location.reload();
}

function scrollToTarget(hash: string): void {
  let id = hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Not an escaped name, so look for it as it is.
  }
  const target = id ? document.getElementById(id) : null;
  if (target) target.scrollIntoView();
  else scrollTo(0, 0);
}

function createView(page: PageData, component: Component<any>) {
  const [state, setState] = createStore<{ props: object }>({ props: page.props });
  return {
    view: { name: page.component, component, state },
    // List items with the same `id` keep their elements.
    update: (props: object) => setState(reconcile({ props }, "id")),
  };
}

let active: Router | undefined;

export function activate(router: Router): void {
  active = router;
  router.listen();
}

function router(): Router {
  if (!active) throw new Error("Call this from an event handler: pages change only in the browser");
  return active;
}

/**
 * Goes to the page at `url` without loading the document again. Resolves to whether that page is now
 * shown, as another visit can replace this one.
 */
export function navigate(url: string | URL, options: NavigateOptions = {}): Promise<boolean> {
  return router().visit(new URL(url, location.href), {
    history: options.replace ? "replace" : "push",
    keepScroll: options.keepScroll,
  });
}

/** Asks the server for this page again, and changes what is different. */
export function reload(): Promise<boolean> {
  return router().visit(new URL(location.href), { history: "replace", keepScroll: true });
}

/**
 * Sends `data` to `url` and shows the page that comes back, after a redirect or directly. `FormData`
 * and `URLSearchParams` go as a form, as a browser sends one, and anything else as JSON.
 *
 * Resolves to whether the answer is now on screen. Rejects with a [[ResponseError]] when the
 * server answered with something else, such as a `404`.
 */
export function submit(url: string | URL, data?: unknown, options: SubmitOptions = {}): Promise<boolean> {
  const form = data instanceof FormData ? toParams(data) : data instanceof URLSearchParams ? data : undefined;
  return router().visit(new URL(url, location.href), {
    history: options.replace ? "replace" : "push",
    keepScroll: options.keepScroll ?? "same",
    method: options.method ?? "POST",
    body: form ? form.toString() : data === undefined ? undefined : JSON.stringify(data),
    type: form ? "application/x-www-form-urlencoded;charset=UTF-8" : data === undefined ? undefined : "application/json",
  });
}

/**
 * Submits a `<form method="post">` without loading the document again: `<form onSubmit={enhance}>`.
 * The form still works before the scripts arrive. One with a file in it is left to the browser.
 * Resolves and rejects as [[submit]] does, so catch a [[ResponseError]] to show it to the visitor.
 */
export async function enhance(event: SubmitEvent): Promise<boolean> {
  const form = event.currentTarget as HTMLFormElement;
  const button = event.submitter;
  const data = new FormData(form, button);
  if ([...data.values()].some(isFile)) return false;
  event.preventDefault();
  return submit(button?.getAttribute("formaction") ?? form.getAttribute("action") ?? location.href, data);
}

function toParams(data: FormData): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of data) {
    if (isFile(value)) throw new TypeError(`Cannot send the file in "${name}": send files with fetch`);
    // A file input left empty.
    params.append(name, typeof value === "string" ? value : "");
  }
  return params;
}

function isFile(value: FormDataEntryValue): boolean {
  return typeof value !== "string" && (value.name !== "" || value.size > 0);
}
