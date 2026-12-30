"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { test, expect, createShopDb, products, menu, act, skipTour, createSchedule, runBackup, filesIn } = require("./baseup");

test("pengguna baru: hubungkan database, backup, buka ulang, lalu restore", async ({ dir, open }) => {
  const source = path.join(dir, "kasir.db");
  const dest = path.join(dir, "backup");
  createShopDb(source);

  const first = await open();
  await skipTour(first.page);
  await createSchedule(first.page, { source, dest });
  await runBackup(first.page);
  expect(filesIn(dest)).toHaveLength(1);
  await first.close();

  // Jadwal dan riwayat masih ada setelah aplikasi dibuka ulang, dan tur tidak muncul lagi.
  const { page } = await open();
  await menu(page, "Database");
  await expect(page.locator(".jobs-grid.body")).toContainText("Kasir harian");
  await expect(page.locator(".tour")).toHaveCount(0);

  await menu(page, "Riwayat");
  await act(page, "hist-row").first().click();
  await act(page, "restore").click();
  const restored = path.join(dir, "hasil.db");
  await page.locator('[data-bind="sqlitePath"]').fill(restored);
  await act(page, "rs-go").click();
  await expect(page.locator(".modal").getByRole("button", { name: "Selesai" })).toBeVisible();
  expect(products(restored)).toEqual(["Kopi", "Teh manis", "Susu é"]);
});

test("pindah komputer: pengaturan dan backup terenkripsi pulih di PC baru", async ({ dir, open }) => {
  const source = path.join(dir, "kasir.db");
  const dest = path.join(dir, "backup");
  const file = path.join(dir, "pengaturan.baseup");
  createShopDb(source);

  const lama = await open("pc-lama");
  await skipTour(lama.page);
  await createSchedule(lama.page, { source, dest, password: "kunci-kasir-1" });
  await runBackup(lama.page);
  await menu(lama.page, "Pengaturan");
  await act(lama.page, "settings-export").click();
  await lama.answerDialogs(file);
  await lama.page.locator("#tr-pw").fill("pindah-rumah-1");
  await lama.page.locator("#tr-again").fill("pindah-rumah-1");
  await act(lama.page, "tr-save").click();
  await expect(lama.page.getByText("Pengaturan tersimpan")).toBeVisible();
  await lama.close();
  const isi = fs.readFileSync(file).toString("latin1");
  for (const rahasia of ["kunci-kasir-1", "Kasir"]) expect(isi).not.toContain(rahasia);

  const baru = await open("pc-baru");
  const { page } = baru;
  await skipTour(page);
  await baru.answerDialogs(file);
  await act(page, "settings-import").first().click();
  await page.locator("#tr-pw").fill("password-salah");
  await act(page, "tr-open").click();
  await expect(page.getByText(/Password salah/)).toBeVisible();
  await page.locator("#tr-pw").fill("pindah-rumah-1");
  await act(page, "tr-open").click();
  await act(page, "tr-apply").click();
  await menu(page, "Database");
  await expect(page.locator(".jobs-grid.body")).toContainText("Kasir harian");

  // PC baru tidak punya riwayat: pilih filenya langsung. Password ikut pindah, jadi tidak ditanyakan.
  await menu(page, "Riwayat");
  await act(page, "restore-file").click();
  await page.locator("#br-path").fill(dest);
  await page.locator("#br-path").press("Enter");
  // backup disimpan di subfolder per database
  await expect(async () => {
    if (!(await act(page, "br-file").count())) await page.locator(".br-row").first().click({ timeout: 1000 });
    await expect(act(page, "br-file")).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  await act(page, "br-file").click();
  await expect(act(page, "rs-go")).toBeVisible();
  await expect(page.locator("#rs-pw")).toHaveCount(0);
  const restored = path.join(dir, "hasil.db");
  await page.locator('[data-bind="sqlitePath"]').fill(restored);
  await act(page, "rs-go").click();
  await expect(page.locator(".modal").getByRole("button", { name: "Selesai" })).toBeVisible();
  expect(products(restored)).toEqual(["Kopi", "Teh manis", "Susu é"]);
});

test("password aplikasi: terkunci saat dibuka ulang", async ({ open }) => {
  const first = await open();
  await skipTour(first.page);
  await menu(first.page, "Pengaturan");
  await act(first.page, "pw-set").click();
  await first.page.locator("#pw-next").fill("rahasia-1");
  await first.page.locator("#pw-again").fill("rahasia-1");
  await act(first.page, "pw-save").click();
  await expect(first.page.getByText("Password aplikasi disimpan")).toBeVisible();
  await first.close();

  const { page } = await open();
  await expect(page.locator("#lock")).toBeVisible();
  expect(await page.evaluate(() => window.api.snapshot().then(() => "terbaca", (e) => e.message))).toMatch(/terkunci/i);
  await page.locator("#lock-pw").fill("salah-salah");
  await page.locator("#lock-pw").press("Enter");
  await expect(page.locator("#lock-err")).toContainText("Password salah");
  await page.locator("#lock-pw").fill("rahasia-1");
  await page.locator("#lock-pw").press("Enter");
  await expect(page.locator("#lock")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Ringkasan" })).toBeVisible();
});

test("tampilan utuh di ukuran jendela terkecil", async ({ open }) => {
  const { app, page } = await open();
  await skipTour(page);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 600));
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThan(960);
  for (const name of ["Ringkasan", "Database", "Folder & File", "Sumber database", "Lokasi simpan", "Riwayat", "Pengaturan"]) {
    await menu(page, name);
    const over = await page.locator("#content").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(over, `halaman ${name} tidak melebar keluar layar`).toBeLessThanOrEqual(0);
  }
});
