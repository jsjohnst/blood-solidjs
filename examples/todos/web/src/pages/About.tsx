import { createSignal } from "solid-js";
import { useHead } from "@solidjs/web";
import type { AboutProps } from "../props";

export default function About(props: AboutProps) {
  const [count, setCount] = createSignal(0);
  useHead({ tag: "title", props: { children: "About" } });
  return (
    <>
      <h1>About</h1>
      <p>Solid pages, served by Blood {props.blood}.</p>
      <button id="count" onClick={() => setCount(count() + 1)}>
        Clicked {count()} times
      </button>
    </>
  );
}
