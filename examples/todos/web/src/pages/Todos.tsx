import { createMemo, For, Show } from "solid-js";
import { enhance } from "blood-solidjs";
import type { TodosProps } from "../props";

export default function Todos(props: TodosProps) {
  const left = createMemo(() => props.todos.filter(todo => !todo.done).length);
  const add = async (event: SubmitEvent) => {
    const form = event.currentTarget as HTMLFormElement;
    if ((await enhance(event)) && !props.error) form.reset();
  };
  return (
    <>
      <h1>{left()} to do</h1>
      <form method="post" action="/" onSubmit={add}>
        <input name="title" aria-label="New todo" placeholder="Buy milk" autocomplete="off" />
        <button>Add</button>
      </form>
      <Show when={props.error}>
        <p role="alert">{props.error}</p>
      </Show>
      <ul>
        <For each={props.todos}>
          {todo => (
            <li>
              <form method="post" action={`/todos/${todo.id}/toggle`} onSubmit={enhance}>
                <button class={["tick", { done: todo.done }]} aria-pressed={todo.done ? "true" : "false"}>
                  {todo.title}
                </button>
              </form>
              <form method="post" action={`/todos/${todo.id}/remove`} onSubmit={enhance}>
                <button aria-label={`Remove ${todo.title}`}>×</button>
              </form>
            </li>
          )}
        </For>
      </ul>
    </>
  );
}
