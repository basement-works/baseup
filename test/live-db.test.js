"use strict";
// Backup lalu restore ke server MySQL/MariaDB dan PostgreSQL sungguhan.
// Dilewati bila alamat servernya tidak diatur, mis.:
//   BASEUP_TEST_MYSQL=mysql://root:password@127.0.0.1:3306
//   BASEUP_TEST_PG=postgres://postgres:password@127.0.0.1:5432
// Hanya database berawalan "baseup_uji" yang dibuat dan dihapus.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { isolate, core } = require("./helpers");

const dir = isolate("live");
const store = core("store");
const mysql = core("drivers/mysql");
const postgres = core("drivers/postgres");
const { DumpWriter } = core("writer");
const { runRestore } = core("restore-task");

const SRC = "baseup_uji";
const NEW = "baseup_uji_baru";
const OPTIONS = { createDatabase: true, dropTable: true, stripDefiner: true };

// Dipakai driver (password polos) dan config (password terenkripsi).
function connection(type, url) {
  const u = new URL(url);
  return { id: type, type, name: type, host: u.hostname, port: Number(u.port), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password) };
}
function config(conn) {
  const cfg = store.loadConfig();
  cfg.connections = [{ ...conn, password: store.encrypt(conn.password) }];
  return cfg;
}
async function dumpTo(driver, conn, name, options) {
  const file = path.join(dir, name);
  const w = new DumpWriter(file);
  await driver.dump(conn, SRC, w, { ...OPTIONS, ...options }, () => {}, null, {});
  await w.close();
  return file;
}

const MYSQL = process.env.BASEUP_TEST_MYSQL;
test("MySQL: backup dan restore utuh, termasuk trigger", { skip: !MYSQL && "BASEUP_TEST_MYSQL tidak diatur" }, async (t) => {
  const conn = connection("mysql", MYSQL);
  const db = await mysql.connect(conn, undefined, { multipleStatements: true });
  const clean = () => db.query(`DROP DATABASE IF EXISTS ${SRC}; DROP DATABASE IF EXISTS ${NEW}`);
  const rows = async (name) => (await db.query(`SELECT id, nama, harga, CAST(dibuat AS CHAR) AS dibuat, HEX(foto) AS foto FROM ${name}.produk ORDER BY id`))[0].map((r) => ({ ...r }));
  try {
    await clean();
    await db.query(`CREATE DATABASE ${SRC} CHARACTER SET utf8mb4; USE ${SRC};
      CREATE TABLE produk(id INT PRIMARY KEY, nama VARCHAR(80), harga DECIMAL(10,2), dibuat DATETIME, foto BLOB);
      INSERT INTO produk VALUES (1, 'Kopi; "é" ☕ it''s', 12500.50, '2026-01-02 03:04:05', X'00FF1A0A'), (2, NULL, 0, NULL, NULL);
      CREATE VIEW murah AS SELECT id FROM produk WHERE harga < 100;
      CREATE TRIGGER rapikan BEFORE INSERT ON produk FOR EACH ROW BEGIN SET NEW.nama = CONCAT(NEW.nama, ';'); END`);
    const before = await rows(SRC);
    const viewOf = async (name) => (await db.query("SELECT VIEW_DEFINITION AS def FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ?", [name]))[0][0].def;
    const sourceView = await viewOf(SRC);
    for (const engine of ["builtin", "tool"]) {
      await t.test(engine, async () => {
        await db.query(`DROP DATABASE IF EXISTS ${NEW}`);
        const file = await dumpTo(mysql, conn, `${engine}.sql`, { engine });
        const req = { source: { path: file }, connectionId: conn.id, dbName: NEW };
        await runRestore(config(conn), { ...req, mode: "new" });
        assert.deepEqual(await rows(NEW), before);
        await db.query(`INSERT INTO ${NEW}.produk VALUES (3, 'baru', 1, NULL, NULL)`);
        assert.equal((await rows(NEW))[2].nama, "baru;", "trigger ikut pulih");
        assert.equal((await db.query(`SELECT COUNT(*) AS n FROM ${NEW}.murah`))[0][0].n, 2, "view ikut pulih");
        assert.ok(!(await viewOf(NEW)).includes(`\`${SRC}\``), "view tidak menunjuk database asal");

        assert.deepEqual([await rows(SRC), await viewOf(SRC)], [before, sourceView], "database asal tidak tersentuh");

        const over = await runRestore(config(conn), { ...req, mode: "overwrite" });
        assert.deepEqual(await rows(NEW), before);
        assert.ok(fs.statSync(over.safety).size > 0, "isi lama disimpan dulu");
      });
    }
    await t.test("backup lama: view memakai nama database asal", async () => {
      await db.query(`DROP DATABASE IF EXISTS ${NEW}`);
      const file = await dumpTo(mysql, conn, "lama.sql", { engine: "builtin" });
      const text = fs.readFileSync(file, "utf8");
      const old = text.replace(/VIEW `murah` AS (.*)/, (_, q) => `VIEW \`${SRC}\`.\`murah\` AS ${q.replace(/from `produk`/i, `from \`${SRC}\`.\`produk\``)}`);
      assert.notEqual(old, text);
      fs.writeFileSync(file, old);
      await runRestore(config(conn), { source: { path: file }, connectionId: conn.id, dbName: NEW, mode: "new" });
      await db.query(`DELETE FROM ${NEW}.produk`);
      assert.equal((await db.query(`SELECT COUNT(*) AS n FROM ${NEW}.murah`))[0][0].n, 0, "view membaca database tujuan");
    });
  } finally {
    await clean();
    await db.end();
  }
});

const PG = process.env.BASEUP_TEST_PG;
test("PostgreSQL: backup dan restore utuh, termasuk trigger", { skip: !PG && "BASEUP_TEST_PG tidak diatur" }, async () => {
  const conn = connection("postgres", PG);
  const run = async (database, ...sql) => {
    const c = postgres.client(conn, database);
    await c.connect();
    try {
      let r;
      for (const s of sql) r = await c.query(s);
      return r.rows;
    } finally {
      await c.end();
    }
  };
  const clean = () => run("postgres", `DROP DATABASE IF EXISTS ${SRC}`, `DROP DATABASE IF EXISTS ${NEW}`);
  const rows = (name) => run(name, "SELECT id, nama, harga, dibuat::text, encode(foto, 'hex') AS foto FROM produk ORDER BY id");
  try {
    await clean();
    await run("postgres", `CREATE DATABASE ${SRC}`);
    await run(
      SRC,
      "CREATE TABLE produk(id serial PRIMARY KEY, nama text, harga numeric(10,2), dibuat timestamp, foto bytea)",
      `INSERT INTO produk(nama, harga, dibuat, foto) VALUES ('Kopi; "é" ☕ it''s', 12500.50, '2026-01-02 03:04:05', '\\x00ff1a0a'), (NULL, 0, NULL, NULL)`,
      "CREATE FUNCTION rapikan() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.nama := NEW.nama || ';'; RETURN NEW; END $$",
      "CREATE TRIGGER rapikan BEFORE INSERT ON produk FOR EACH ROW EXECUTE FUNCTION rapikan()",
    );
    const before = await rows(SRC);
    const file = await dumpTo(postgres, conn, "pg.sql");
    const req = { source: { path: file }, connectionId: conn.id, dbName: NEW };
    await runRestore(config(conn), { ...req, mode: "new" });
    assert.deepEqual(await rows(NEW), before);
    await run(NEW, "INSERT INTO produk(nama) VALUES ('baru')");
    const third = (await rows(NEW))[2];
    assert.deepEqual([third.id, third.nama], [3, "baru;"], "urutan id dan trigger ikut pulih");

    const over = await runRestore(config(conn), { ...req, mode: "overwrite" });
    assert.deepEqual(await rows(NEW), before);
    assert.ok(fs.statSync(over.safety).size > 0, "isi lama disimpan dulu");
  } finally {
    await clean();
  }
});
