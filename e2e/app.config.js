"use strict";
// E2E aplikasi desktop: Playwright membuka Baseup sungguhan dan mengkliknya seperti pengguna.
//   pnpm test:e2e
//   BASEUP_EXE=path\ke\Baseup.exe pnpm test:e2e   -> menguji hasil build, bukan kode sumber
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "app",
  outputDir: "results/app",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1, // satu jendela aplikasi pada satu waktu
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
});
