import { renderToString } from "@solidjs/web";
import { findPage, type LayoutModule, type PageModule } from "./pages";
import { type PageData, Root } from "./root";

/**
 * Makes the function that `solid.ssr` calls inside the Blood process: a page's JSON in, and JSON of
 * its HTML out, or of the error that stopped it. It uses nothing but the language itself, because
 * there is no Node.js or DOM where it runs.
 */
export function createRenderer(app: { pages: Record<string, PageModule>; dir: string; layout: LayoutModule }): (page: string) => string {
  return text => {
    try {
      const page = JSON.parse(text) as PageData;
      const view = { name: page.component, component: findPage(app.pages, app.dir, page.component).default, state: { props: page.props } };
      const info = { component: page.component, url: page.url };
      const session = { view: () => view, info: () => info, pending: () => false };
      let head = "";
      const body = renderToString(() => <Root session={session} layout={app.layout.default} />, {
        noScripts: true,
        onHead: tags => {
          head = tags;
        },
      });
      return JSON.stringify({ head, body, error: null });
    } catch (error) {
      return JSON.stringify({ head: "", body: "", error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
    }
  };
}
