import { omit } from "solid-js";
import type { JSX } from "@solidjs/web";
import { navigate, type NavigateOptions } from "./router";

export type LinkProps = Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick"> & NavigateOptions & { href: string };

/** An `<a>` to another page of the app, shown without loading the document again. */
export function Link(props: LinkProps): JSX.Element {
  const rest = omit(props, "replace", "keepScroll");
  return (
    <a
      {...rest}
      onClick={(event: MouseEvent & { currentTarget: HTMLAnchorElement }) => {
        const link = event.currentTarget;
        // A new tab, a download, or a jump within the page is the browser's.
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
        if (link.hash && link.pathname === location.pathname && link.search === location.search) return;
        event.preventDefault();
        void navigate(link.href, { replace: props.replace, keepScroll: props.keepScroll });
      }}
    />
  );
}
