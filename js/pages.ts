import type { Component, ParentComponent } from "solid-js";

export interface PageModule {
  default: Component<any>;
}

export interface LayoutModule {
  default?: ParentComponent;
}

/** The module for the page `name`, from what `import.meta.glob` found under `dir`. */
export function findPage<T>(pages: Record<string, T>, dir: string, name: string): T {
  for (const extension of ["tsx", "jsx"]) {
    const path = `${dir}/${name}.${extension}`;
    if (Object.hasOwn(pages, path)) return pages[path]!;
  }
  throw new Error(`There is no page "${name}": expected ${dir}/${name}.tsx`);
}
