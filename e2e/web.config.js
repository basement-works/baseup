"use strict";
// E2E situs: menguji hasil `next build` lewat `next start`.
//   pnpm --dir web build && pnpm test:e2e:web
const crypto = require("node:crypto");
const path = require("node:path");
const { defineConfig, devices } = require("@playwright/test");

const PORT = 3217;
// Login admin khusus uji, dibuat acak dan diwariskan ke proses tes lewat env.
process.env.E2E_ADMIN_USER ||= "admin-e2e";
process.env.E2E_ADMIN_PASSWORD ||= crypto.randomBytes(12).toString("hex");

module.exports = defineConfig({
  testDir: "web",
  outputDir: "results/web",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "en-US",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Di Windows memakai Edge bawaan, jadi tidak perlu mengunduh browser.
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", testMatch: "site.spec.js", use: { viewport: { width: 375, height: 740 }, hasTouch: true, userAgent: devices["Pixel 7"].userAgent } },
  ],
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    cwd: path.join(__dirname, "..", "web"),
    url: `http://localhost:${PORT}/en`,
    timeout: 60_000,
    env: {
      ADMIN_USERNAME: process.env.E2E_ADMIN_USER,
      ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
      ADMIN_SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
      // Dikosongkan agar artikel uji tidak pernah di-commit ke repo sungguhan.
      GITHUB_TOKEN: "",
      GITHUB_REPO: "",
    },
  },
});
