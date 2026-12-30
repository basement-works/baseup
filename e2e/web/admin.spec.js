"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const slug = `uji-e2e-${Date.now()}`;
const file = path.join(__dirname, "..", "..", "web", "content", "blog", `${slug}.md`);
test.afterAll(() => fs.rmSync(file, { force: true })); // bila tes berhenti di tengah jalan

const signIn = async (page, password) => {
  await page.goto("/admin/login");
  await page.locator('[name="username"]').fill(process.env.E2E_ADMIN_USER);
  await page.locator('[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
};

test("admin tertutup tanpa login dan menolak password salah", async ({ page }) => {
  for (const url of ["/admin", "/admin/posts/new", "/admin/posts/first-scheduled-backup"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/admin\/login$/);
  }
  await signIn(page, "bukan-passwordnya");
  await expect(page.locator('p[role="alert"]')).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("tulis, terbitkan, baca, lalu hapus artikel", async ({ page }) => {
  await signIn(page, process.env.E2E_ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/posts/new");
  await page.locator('[name="title"]').fill("Artikel uji E2E");
  await page.locator('[name="excerpt"]').fill("Ditulis oleh tes otomatis.");
  await page.locator('[name="authorName"]').fill("Tim Uji");
  await page.locator('[name="slug"]').fill(slug);
  await page.locator(".prose-blog").click();
  await page.keyboard.type("Paragraf pertama dari tes.");
  const draft = page.locator('[name="draft"]');
  if (await draft.isChecked()) await draft.locator("xpath=ancestor::label").click();
  await page.getByRole("button", { name: /^(Publish|Terbitkan)$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/posts/${slug}`));

  const lang = await page.locator('[name="lang"]').inputValue();
  await page.goto(`/${lang}/blog/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Artikel uji E2E" })).toBeVisible();
  await expect(page.getByText("Paragraf pertama dari tes.")).toBeVisible();
  await expect(page.getByText("Tim Uji").first()).toBeVisible();

  await page.goto(`/admin/posts/${slug}`);
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /^(Delete|Hapus)$/ }).click();
  await expect(page).toHaveURL(/\/admin\?deleted=1$/);
  expect(fs.existsSync(file)).toBe(false);
});
