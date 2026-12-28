import { expect, type Page, test } from "@playwright/test";

/** Answers the browser half's requests for `path` with a page, or with whatever `answer` says. */
async function answer(page: Page, path: string, reply: { component?: string; props?: object; status?: number; headers?: Record<string, string>; wait?: Promise<unknown> }) {
  const version = await page.evaluate(() => JSON.parse(document.getElementById("blood-solid-page")!.textContent!).version);
  await page.route(path, async route => {
    if (!route.request().headers()["x-blood-solid"]) return route.fallback();
    await reply.wait;
    const body = reply.component && JSON.stringify({ component: reply.component, props: reply.props, url: path, version });
    await route.fulfill({
      status: reply.status ?? 200,
      contentType: "application/json",
      headers: { ...(body ? { "X-Blood-Solid": "true" } : {}), ...reply.headers },
      body: body ?? "",
    }).catch(() => {}); // The page may have given up on the request.
  });
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const historyLength = (page: Page) => page.evaluate(() => history.length);

/** Makes every page long enough to scroll. */
async function tall(page: Page) {
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("main { min-height: 4000px }");
      document.adoptedStyleSheets = [sheet];
    });
  });
}

async function scrollTo(page: Page, y: number) {
  await page.evaluate(top => window.scrollTo(0, top), y);
  await expect.poll(() => page.evaluate(() => history.state?.scroll?.[1])).toBe(y);
}

test("no prop can take the place of the page", async ({ page }) => {
  await page.goto("/");
  await answer(page, "/about", { component: "About", props: { blood: "1", component: "script", children: "window.pwned = 1" } });
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading")).toHaveText("About");
  expect(await page.evaluate(() => "pwned" in window)).toBe(false);
});

test("back, forward and reload return to where the page was scrolled to", async ({ page }) => {
  await tall(page);
  await page.goto("/");
  await scrollTo(page, 500);
  await page.getByRole("link", { name: "About" }).evaluate((link: HTMLElement) => link.click());
  await expect(page.getByRole("heading")).toHaveText("About");
  expect(await scrollY(page)).toBe(0);
  await scrollTo(page, 300);
  for (let round = 0; round < 2; round++) {
    await page.goBack();
    await expect(page).toHaveTitle("Todos");
    await expect.poll(() => scrollY(page)).toBe(500);
    await page.goForward();
    await expect(page).toHaveTitle("About");
    await expect.poll(() => scrollY(page)).toBe(300);
  }
  await page.reload();
  await expect.poll(() => scrollY(page)).toBe(300);
});

test("history shows the page its address names, also across fragments", async ({ page }) => {
  await page.goto("/about");
  await page.getByRole("link", { name: "Todos" }).click();
  await expect(page).toHaveTitle("Todos");
  await page.evaluate(() => {
    location.hash = "#100%";
  });
  await page.evaluate(() => history.go(-2));
  await expect(page).toHaveTitle("About");
  await page.evaluate(() => history.go(2));
  await expect(page).toHaveTitle("Todos");
  expect(new URL(page.url()).pathname).toBe("/");
});

test("a form that comes back to its page adds no history and keeps the scroll position", async ({ page }) => {
  await tall(page);
  await page.goto("/");
  await scrollTo(page, 200);
  const before = await historyLength(page);
  const tick = page.getByRole("button", { name: "Write a page", exact: true });
  for (const pressed of ["true", "false"]) {
    await tick.evaluate((button: HTMLElement) => button.click());
    await expect(tick).toHaveAttribute("aria-pressed", pressed);
  }
  expect(await historyLength(page)).toBe(before);
  expect(await scrollY(page)).toBe(200);
});

test("a form can lead to another page, which opens at its top", async ({ page }) => {
  await tall(page);
  await page.goto("/");
  await answer(page, "/todos/1/toggle", { status: 204, headers: { "X-Blood-Solid-Location": "/about" } });
  await scrollTo(page, 200);
  await page.getByRole("button", { name: "Write a handler", exact: true }).evaluate((button: HTMLElement) => button.click());
  await expect(page).toHaveURL("/about");
  await expect(page).toHaveTitle("About");
  expect(await scrollY(page)).toBe(0);
});

test("a form can lead to another site", async ({ page }) => {
  await page.goto("/");
  await page.route("https://pay.example/**", route => route.fulfill({ contentType: "text/html", body: "<h1>Pay</h1>" }));
  await answer(page, "/todos/1/toggle", { status: 204, headers: { "X-Blood-Solid-Location": "https://pay.example/1" } });
  await page.getByRole("button", { name: "Write a handler", exact: true }).click();
  await expect(page).toHaveURL("https://pay.example/1");
});

test("a link to something that is not a page loads it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "About" }).evaluate((link: HTMLAnchorElement) => link.setAttribute("href", "/icon.svg"));
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL("/icon.svg");
});

test("a new build on the server loads the document again", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.route("/about", async route => {
    if (!route.request().headers()["x-blood-solid"]) return route.fallback();
    await route.fulfill({ headers: { "X-Blood-Solid": "true" }, json: { component: "Gone", props: {}, url: "/about", version: "newer" } });
  });
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveTitle("About");
  expect(await page.evaluate(() => "sameDocument" in window)).toBe(false);
});

test("a visit during a submission does not cancel it, or make it look accepted", async ({ page }) => {
  await page.goto("/");
  let release = () => {};
  const wait = new Promise<void>(done => (release = done));
  let posts = 0;
  let failed = 0;
  page.on("requestfailed", request => (failed += request.method() === "POST" ? 1 : 0));
  await page.route("/", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    posts++;
    await wait;
    await route.continue();
  });
  await page.getByLabel("New todo").fill("x".repeat(81));
  await page.getByRole("button", { name: "Add" }).click();
  await expect.poll(() => posts).toBe(1);
  const tick = page.getByRole("button", { name: "Write a handler", exact: true });
  const pressed = await tick.getAttribute("aria-pressed");
  await tick.click();
  await expect(tick).not.toHaveAttribute("aria-pressed", pressed!);
  const answered = page.waitForResponse(response => response.request().method() === "POST" && response.status() === 422);
  release();
  await answered;
  await expect(page.getByLabel("New todo")).toHaveValue("x".repeat(81));
  expect(failed).toBe(0);
  await tick.click();
  await expect(tick).toHaveAttribute("aria-pressed", pressed!);
});

test("a redirect cannot run a script", async ({ page }) => {
  await page.goto("/");
  await answer(page, "/todos/1/toggle", { status: 204, headers: { "X-Blood-Solid-Location": "javascript:void(window.pwned=1)" } });
  const refused = page.waitForEvent("pageerror");
  await page.getByRole("button", { name: "Write a handler", exact: true }).click();
  expect((await refused).message).toContain("Cannot follow a redirect to javascript:");
  expect(await page.evaluate(() => "pwned" in window)).toBe(false);
});

test("a submission that another visit overtakes still shows", async ({ page }) => {
  await page.goto("/");
  let release = () => {};
  const wait = new Promise<void>(done => (release = done));
  await page.route("/", async route => {
    if (route.request().method() !== "POST") return route.fallback();
    await wait;
    await route.continue();
  });
  await page.getByLabel("New todo").fill("Overtaken");
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("link", { name: "About" }).click();
  await page.getByRole("link", { name: "Todos" }).click();
  await expect(page).toHaveTitle("Todos");
  await expect(page.getByRole("listitem")).toHaveCount(2);
  release();
  await expect(page.getByRole("button", { name: "Overtaken", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove Overtaken" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
});

test("a link clicked while going back keeps the entry gone back to", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveTitle("About");
  let held = 0;
  await page.route("/", route => void (route.request().headers()["x-blood-solid"] ? held++ : route.fallback()));
  await page.evaluate(() => history.back());
  await expect.poll(() => held).toBe(1);
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL("/about");
  await page.unroute("/");
  await page.goBack();
  await expect(page).toHaveTitle("Todos");
  await expect(page).toHaveURL("/");
});

test("a submission that a link overtakes after a deploy does not cancel the link", async ({ page }) => {
  await page.goto("/");
  let release = () => {};
  const wait = new Promise<void>(done => (release = done));
  // The server has a newer build by now, so the link loads its document, which takes a while.
  await page.route(/\/(about)?$/, async route => {
    const request = route.request();
    if (request.method() === "POST") {
      await wait;
      return route.fulfill({ status: 204, headers: { "X-Blood-Solid-Location": "/" } });
    }
    if (request.headers()["x-blood-solid"]) {
      return route.fulfill({ headers: { "X-Blood-Solid": "true" }, json: { component: "About", props: {}, url: "/about", version: "newer" } });
    }
    release();
    await new Promise(done => setTimeout(done, 700));
    await route.fallback().catch(() => {}); // The browser gave up on it.
  });
  await page.getByLabel("New todo").fill("Before the deploy");
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL("/about");
  await expect(page).toHaveTitle("About");
});
