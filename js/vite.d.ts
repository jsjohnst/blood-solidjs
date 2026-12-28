import type { Options as SolidOptions } from "@solidjs/vite-plugin";
import type { PluginOption } from "vite";

export interface BloodSolidOptions {
  /** The folder with one component per page, from the Vite root. Default: `"src/pages"`. */
  pages?: string;
  /** A component that wraps every page and stays when the page changes. Default: `"src/layout.tsx"`, if it exists. */
  layout?: string;
  /** Options for `@solidjs/vite-plugin`, which this plugin adds for you. */
  solid?: Omit<Partial<SolidOptions>, "ssr" | "start">;
}

/** Builds Solid pages for the `solid` package in Blood. */
export default function bloodSolid(options?: BloodSolidOptions): PluginOption;
