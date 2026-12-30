"use strict";
const { test, expect } = require("@playwright/test");

const PAGES = ["/en", "/id", "/en/blog", "/id/blog", "/en/blog/first-scheduled-backup", "/en/changelog", "/id/changelog"];

for (const url of PAGES) {
  test(`${url} tampil tanpa error dan tidak melebar`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(url);
    expect(res.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", url.split("/")[1]);
    await expect(page.locator("h1").first()).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, "halaman tidak melebar keluar layar").toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("alamat tanpa bahasa mengikuti bahasa browser", async ({ browser }) => {
  for (const [locale, path] of [["id-ID", "/id"], ["en-US", "/en"]]) {
    const ctx = await browser.newContext({ locale });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await ctx.close();
  }
});

test("tema dan bahasa bisa diganti, dan pilihannya diingat", async ({ page }) => {
  await page.goto("/en");
  const html = page.locator("html");
  const wasDark = await html.evaluate((e) => e.classList.contains("dark"));
  await page.getByRole("button", { name: /Switch to (dark|light) theme/ }).click();
  await expect.poll(() => html.evaluate((e) => e.classList.contains("dark"))).toBe(!wasDark);
  await page.reload();
  expect(await html.evaluate((e) => e.classList.contains("dark"))).toBe(!wasDark);

  await page.locator("header").getByRole("button", { name: /Indonesia|^ID$/i }).click();
  await expect(page).toHaveURL(/\/id$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/id$/);
});

test("menu mobile memenuhi layar dan menutup setelah dipilih", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.goto("/en");
  await page.getByRole("button", { name: "Menu" }).click();
  const nav = page.locator("#mobile-nav");
  await expect(nav).toBeVisible();
  // Ditunggu, karena menu masuk dengan animasi singkat.
  const bottom = async () => { const b = await nav.boundingBox(); return Math.round(b.y + b.height); };
  await expect.poll(bottom).toBe(page.viewportSize().height);
  await nav.getByRole("link", { name: "Changelog" }).click();
  await expect(page).toHaveURL(/\/en\/changelog$/);
  await expect(nav).toHaveCount(0);
});

test("artikel yang tidak ada menampilkan halaman 404", async ({ page }) => {
  await page.goto("/en/blog/tidak-ada-artikel-ini");
  await expect(page.getByText("404").first()).toBeVisible();
});
