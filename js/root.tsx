import { type Accessor, type Component, createContext, type ParentComponent, Show, untrack, useContext } from "solid-js";
import type { JSX } from "@solidjs/web";

/** What the server sends for a page. `props` is the Blood value the handler gave it. */
export interface PageData {
  component: string;
  props: object;
  url: string;
  version: string;
}

/** The page on screen. `state` is a store, so new props change only what reads them. */
export interface View {
  name: string;
  component: Component<any>;
  state: { props: object };
}

export interface PageInfo {
  /** The name the handler gave to `solid.page`. */
  component: string;
  /** Path and query. */
  url: string;
}

export interface Session {
  view: Accessor<View>;
  info: Accessor<PageInfo>;
  pending: Accessor<boolean>;
}

const SessionContext = createContext<Session>();

/** Which page is shown, for a menu that marks the current one. */
export function usePage(): Accessor<PageInfo> {
  return useContext(SessionContext).info;
}

/** Whether the next page is on its way. */
export function usePending(): Accessor<boolean> {
  return useContext(SessionContext).pending;
}

/** The same tree on the server and in the browser, which hydration depends on. */
export function Root(props: { session: Session; layout?: ParentComponent }): JSX.Element {
  // Keyed on the view, so a page never sees the props of the one that replaces it.
  const page = () => (
    <Show when={props.session.view()} keyed>
      {/* Not `<Dynamic>`: a prop named `component` would take the place of the page. */}
      {(view: View) => <view.component {...view.state.props} />}
    </Show>
  );
  // The build decides whether there is a layout, so it never changes.
  const Layout = untrack(() => props.layout);
  return <SessionContext value={props.session}>{Layout ? <Layout>{page()}</Layout> : page()}</SessionContext>;
}
