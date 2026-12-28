import { defineConfig } from "@playwright/test";

/** Drives the todos example, already built: see "Work on it" in the README. */
export default defineConfig({
  testDir: "e2e",
  // The example keeps one list for every visitor.
  workers: 1,
  use: { baseURL: "http://localhost:8080" },
  webServer: { command: "./dist/todos", url: "http://localhost:8080", reuseExistingServer: false },
});
