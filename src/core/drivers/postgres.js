"use strict";
// Driver PostgreSQL. Dump memakai pg_dump (format plain .sql) agar hasilnya
// 100% kompatibel; koneksi/daftar database memakai library `pg`.
const { Client } = require("pg");
const { findTool, pipeTool } = require("../tools");

function client(c, database) {
  return new Client({
    host: c.host || "127.0.0.1",
    port: Number(c.port) || 5432,
    user: c.user,
    password: c.password || undefined,
    database: database || c.maintenanceDb || "postgres",
    ssl: c.ssl ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15000,
  });
}

async function testConnection(c) {
  const cl = client(c);
  await cl.connect();
  try {
    const r = await cl.query("SHOW server_version");
    return { version: "PostgreSQL " + r.rows[0].server_version };
  } finally {
    await cl.end().catch(() => {});
  }
}

async function listDatabases(c, { includeSystem = false } = {}) {
  const cl = client(c);
  await cl.connect();
  try {
    const r = await cl.query(
      `SELECT datname AS name, pg_database_size(datname) AS size
       FROM pg_database WHERE datistemplate = false AND datallowconn ORDER BY datname`,
    );
    return r.rows
      .map((x) => ({
        name: x.name,
        size: Number(x.size) || 0,
        tables: null,
        system: x.name === "postgres",
      }))
      .filter((x) => includeSystem || !x.system);
  } finally {
    await cl.end().catch(() => {});
  }
}

async function dump(c, db, writer, opt, onProgress, signal, settings) {
  const exe = findTool("pg_dump", settings.pgDumpPath);
  if (!exe)
    throw new Error(
      "pg_dump tidak ditemukan. Install PostgreSQL client tools atau atur lokasi pg_dump di Pengaturan.",
    );
  const args = [
    `--host=${c.host || "127.0.0.1"}`,
    `--port=${Number(c.port) || 5432}`,
    `--username=${c.user}`,
    "--format=plain",
    "--encoding=UTF8",
    "--no-password",
  ];
  if (opt.createDatabase) args.push("--create");
  if (opt.dropTable) args.push("--clean", "--if-exists");
  if (opt.stripDefiner) args.push("--no-owner");
  args.push(`--dbname=${db}`);
  onProgress({ table: "(pg_dump)", tableIndex: 0, tableCount: 0, rows: 0 });
  await pipeTool(
    exe,
    args,
    { PGPASSWORD: c.password || "", PGSSLMODE: c.ssl ? "require" : "prefer" },
    writer,
    {
      signal,
      onBytes: (b) => onProgress({ table: "(pg_dump)", bytes: b }),
    },
  );
}

module.exports = {
  testConnection,
  listDatabases,
  dump,
  client,
  defaultPort: 5432,
};
