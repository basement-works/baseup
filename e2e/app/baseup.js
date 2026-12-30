"use strict";
// Membuka aplikasi dengan folder data dan profil sendiri, terpisah dari Baseup milik pengguna.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test: base, expect, _electron } = require("@playwright/test");

const ROOT = path.join(__dirname, "..", "..");
const EXE = process.env.BASEUP_EXE;

const test = base.extend({
  // Folder sementara untuk satu tes.
  dir: async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-e2e-"));
    await use(dir);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  },

  // open("pc-a") membuka aplikasi sebagai komputer "pc-a"; panggil lagi untuk membukanya ulang.
  open: async ({ dir }, use, info) => {
    const running = new Set();
    const errors = [];
    const open = async (pc = "pc") => {
      const env = { ...process.env, BASEUP_DATA_DIR: path.join(dir, pc, "data") };
      delete env.ELECTRON_RUN_AS_NODE;
      const app = await _electron.launch({
        executablePath: EXE || require("electron"),
        args: [...(EXE ? [] : [ROOT]), `--user-data-dir=${path.join(dir, pc, "profile")}`],
        env,
      });
      const page = await app.firstWindow();
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      const session = {
        app,
        page,
        // Dialog file Windows tidak bisa diklik Playwright, jadi jawabannya ditetapkan.
        answerDialogs: (file) =>
          app.evaluate(({ dialog }, f) => {
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
            dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
          }, file),
        close: async () => {
          running.delete(session);
          await app.close();
        },
      };
      running.add(session);
      return session;
    };
    await use(open);
    for (const s of [...running]) {
      if (info.status !== info.expectedStatus) await s.page.screenshot({ path: info.outputPath("layar.png") }).catch(() => {});
      await s.close();
    }
    expect(errors, "tidak ada error di konsol aplikasi").toEqual([]);
  },
});

function createShopDb(file) {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE produk(id INTEGER PRIMARY KEY, nama TEXT); INSERT INTO produk(nama) VALUES ('Kopi'),('Teh manis'),('Susu é');");
  db.close();
}

function products(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare("SELECT nama FROM produk ORDER BY id").all().map((r) => r.nama);
  } finally {
    db.close();
  }
}

const menu = (page, name) => page.locator(".app").getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
const act = (page, name, extra = "") => page.locator(`[data-act="${name}"]${extra}`);

async function skipTour(page) {
  await page.locator('[data-tour="skip"]').click();
  await expect(page.locator(".tour")).toHaveCount(0);
}

// Koneksi SQLite + jadwal harian lewat wizard, dari aplikasi yang masih kosong.
async function createSchedule(page, { source, dest, password }) {
  await act(page, "new-conn").first().click();
  await act(page, "cn-type", '[data-v="sqlite"]').click();
  await page.locator("#cn-name").fill("Kasir");
  await page.locator("#cn-path").fill(source);
  await act(page, "cn-test").click();
  await expect(page.getByText("Koneksi berhasil")).toBeVisible();
  await act(page, "cn-save").click();
  await expect(page.locator(".modal")).toHaveCount(0);

  await act(page, "new-db").first().click();
  await act(page, "wz-dbmode", '[data-v="all"]').click();
  await page.locator("#wz-name").fill("Kasir harian");
  await act(page, "wz-next").click();
  await act(page, "wz-next").click();
  await page.locator("#wz-dest").fill(dest);
  if (password) {
    await page.locator(".opt", { hasText: "Kunci dengan password" }).locator(".sw").click();
    await page.locator("#wz-encpw").fill(password);
    await page.locator('[data-bind="job.encryption.again"]').fill(password);
  }
  await act(page, "wz-next").click();
  await expect(page.locator(".summary")).toContainText("Kasir harian");
  await act(page, "wz-save").click();
  await expect(page.locator(".modal")).toHaveCount(0);
}

async function runBackup(page) {
  await menu(page, "Database");
  await act(page, "run-job").click();
  await expect(page.locator(".jobs-grid.body .c-last")).toContainText(/berhasil/i);
}

// Semua file di bawah sebuah folder.
const filesIn = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));

module.exports = { test, expect, createShopDb, products, menu, act, skipTour, createSchedule, runBackup, filesIn };
