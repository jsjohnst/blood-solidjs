import { expect, test } from "@playwright/test";

let problems: string[];

test.beforeEach(({ page }) => {
  problems = [];
  page.on("pageerror", error => problems.push(error.message));
  page.on("console", message => {
    if (message.type() === "warning" || message.type() === "error") problems.push(message.text());
  });
});

test("the server sends the page rendered, and it works without scripts", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading")).toHaveText("1 to do");
  await page.getByLabel("New todo").fill("No scripts");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("button", { name: "No scripts", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove No scripts" }).click();
  await expect(page.getByRole("button", { name: "No scripts", exact: true })).toHaveCount(0);
  await context.close();
});

test("Solid takes over the elements the server made", async ({ page }) => {
  // Before any script runs, mark an element. If hydration made new ones, the mark would be gone.
  await page.route("**/assets/client-*.js", async route => {
    await page.evaluate(() => document.querySelector("h1")!.setAttribute("data-from-server", ""));
    await route.continue();
  });
  await page.goto("/about");
  await expect(page).toHaveTitle("About");
  await page.locator("#count").click();
  await expect(page.locator("#count")).toHaveText("Clicked 1 times");
  await expect(page.locator("h1")).toHaveAttribute("data-from-server", "");
  await expect(page.locator("h1")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("a link changes the page and keeps the document", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading")).toHaveText("About");
  await expect(page).toHaveURL("/about");
  await expect(page).toHaveTitle("About");
  await expect(page.getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.getByRole("heading")).toHaveText("1 to do");
  await expect(page).toHaveTitle("Todos");
  await page.goForward();
  await expect(page.getByRole("heading")).toHaveText("About");
  expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);
  expect(problems).toEqual([]);
});

test("a form changes only the rows that changed", async ({ page }) => {
  await page.goto("/");
  const first = page.getByRole("listitem").first();
  await first.evaluate(row => row.setAttribute("data-kept", ""));
  await page.getByLabel("New todo").fill("Buy milk");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("heading")).toHaveText("2 to do");
  await expect(page.getByLabel("New todo")).toHaveValue("");
  await expect(first).toHaveAttribute("data-kept", "");
  await page.getByRole("button", { name: "Buy milk", exact: true }).click();
  await expect(page.getByRole("button", { name: "Buy milk", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Remove Buy milk" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await expect(first).toHaveAttribute("data-kept", "");
  await expect(page).toHaveURL("/");
  expect(problems).toEqual([]);
});

test("a refused form shows why and keeps what was typed", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("New todo").fill("x".repeat(81));
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("alert")).toHaveText("Give a title of 1 to 80 characters.");
  await expect(page.getByLabel("New todo")).toHaveValue("x".repeat(81));
});

test("no page needs an inline script", async ({ page }) => {
  await page.route("/about", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": "default-src 'self'" } });
  });
  await page.goto("/about");
  await page.locator("#count").click();
  await expect(page.locator("#count")).toHaveText("Clicked 1 times");
  expect(problems).toEqual([]);
});
