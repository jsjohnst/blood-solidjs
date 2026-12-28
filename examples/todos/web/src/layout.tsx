import type { ParentProps } from "solid-js";
import { Link, usePage, usePending } from "blood-solidjs";
import "./app.css";

export default function Layout(props: ParentProps) {
  const page = usePage();
  const pending = usePending();
  const current = (name: string) => (page().component === name ? "page" : undefined);
  return (
    <>
      <nav aria-busy={pending() ? "true" : "false"}>
        <Link href="/" aria-current={current("Todos")}>Todos</Link>
        <Link href="/about" aria-current={current("About")}>About</Link>
      </nav>
      <main>{props.children}</main>
    </>
  );
}
