'use strict';
// Driver MySQL / MariaDB.
// Engine bawaan menghasilkan full dump SQL (struktur + data + view + trigger +
// routine + event) tanpa membutuhkan mysqldump. Bila diinginkan, mysqldump
// resmi juga bisa dipakai.
const net = require('net');
const mysql = require('mysql2');
const { escape } = mysql;
const { findTool, pipeTool } = require('../tools');
const { sslOptions, mysqldumpSslArgs, verifyServerName } = require('../tls');

const SYSTEM_DBS = ['information_schema', 'performance_schema', 'mysql', 'sys'];
// Kode tipe kolom numerik (protocol MySQL) -> ditulis tanpa tanda kutip.
const NUMERIC_CODES = new Set([0, 1, 2, 3, 4, 5, 8, 9, 13, 246]);
const NUMERIC_NAMES = new Set(['DECIMAL', 'NEWDECIMAL', 'TINY', 'SHORT', 'LONG', 'FLOAT', 'DOUBLE', 'LONGLONG', 'INT24', 'YEAR']);
const BATCH_BYTES = 512 * 1024;

const qi = (name) => '`' + String(name).replace(/`/g, '``') + '`';
const stripDefiner = (sql) => sql.replace(/\s+DEFINER\s*=\s*(`[^`]*`|'[^']*'|[^\s@]+)@(`[^`]*`|'[^']*'|\S+)/gi, '');

async function connect(c, database, extra = {}) {
  const host = c.host || '127.0.0.1';
  const ssl = sslOptions(c);
  // mysql2 mencocokkan alamat IP dengan "localhost"; untuk IP dicocokkan sendiri di bawah
  const checkIp = ssl && ssl.verifyIdentity && net.isIP(host);
  if (checkIp) ssl.verifyIdentity = false;
  const conn = mysql.createConnection({
    host,
    port: Number(c.port) || 3306,
    user: c.user,
    password: c.password || undefined,
    database: database || undefined,
    ssl,
    charset: 'UTF8MB4_GENERAL_CI',
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    connectTimeout: 15000,
    ...extra,
  });
  // koneksi yang putus saat menganggur jangan menjatuhkan aplikasi; query berikutnya tetap gagal
  conn.on('error', () => {});
  if (checkIp) verifyServerName(conn, host);
  await new Promise((resolve, reject) => conn.connect((e) => (e ? reject(e) : resolve())));
  return conn.promise();
}

async function testConnection(c) {
  const conn = await connect(c);
  try {
    const [[row]] = await conn.query('SELECT VERSION() AS v');
    return { version: row.v };
  } finally {
    await conn.end().catch(() => {});
  }
}

async function listDatabases(c, { includeSystem = false } = {}) {
  const conn = await connect(c);
  try {
    const [rows] = await conn.query(
      `SELECT s.SCHEMA_NAME AS name,
              COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS size,
              COUNT(t.TABLE_NAME) AS tables
       FROM information_schema.SCHEMATA s
       LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME
       GROUP BY s.SCHEMA_NAME ORDER BY s.SCHEMA_NAME`
    );
    return rows
      .map((r) => ({ name: r.name, size: Number(r.size) || 0, tables: Number(r.tables) || 0, system: SYSTEM_DBS.includes(r.name.toLowerCase()) }))
      .filter((r) => includeSystem || !r.system);
  } finally {
    await conn.end().catch(() => {});
  }
}

function formatValue(v, numeric) {
  if (v === null || v === undefined) return 'NULL';
  if (Buffer.isBuffer(v)) return v.length ? '0x' + v.toString('hex') : "''";
  if (numeric) return String(v);
  return escape(String(v));
}

function typeCast(field, next) {
  if (field.type === 'JSON') return field.string('utf8');
  if (field.type === 'GEOMETRY') return field.buffer();
  if (NUMERIC_NAMES.has(field.type)) return field.string();
  return next();
}

// Urutkan view agar view yang direferensikan view lain dibuat lebih dulu.
function orderViews(views) {
  const names = new Set(views.map((v) => v.name));
  const deps = new Map(views.map((v) => [v.name, [...names].filter((n) => n !== v.name && (v.def || '').includes('`' + n + '`'))]));
  const out = [];
  const seen = new Set();
  const visit = (n, stack = new Set()) => {
    if (seen.has(n) || stack.has(n)) return;
    stack.add(n);
    for (const d of deps.get(n) || []) visit(d, stack);
    seen.add(n);
    out.push(n);
  };
  views.forEach((v) => visit(v.name));
  return out;
}

async function dumpBuiltin(c, db, writer, opt, onProgress, signal) {
  const conn = await connect(c);
  const abort = () => conn.destroy();
  signal?.addEventListener('abort', abort, { once: true });
  const check = () => { if (signal?.aborted) throw new Error('Dibatalkan'); };
  const w = (s) => writer.write(s);
  try {
    // Dengan database aktif, SHOW CREATE VIEW tidak menulis nama database asal, sehingga
    // view bisa dipulihkan ke database mana pun.
    await conn.query(`USE ${qi(db)}`);
    await conn.query("SET SESSION time_zone = '+00:00'");
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION /*!40100 WITH CONSISTENT SNAPSHOT */');
    const [[ver]] = await conn.query('SELECT VERSION() AS v');

    const [tables] = await conn.query(
      'SELECT TABLE_NAME AS name, TABLE_TYPE AS type, TABLE_ROWS AS est FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
      [db]
    );
    const baseTables = tables.filter((t) => t.type !== 'VIEW');
    const [viewRows] = await conn.query('SELECT TABLE_NAME AS name, VIEW_DEFINITION AS def FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ?', [db]);

    await w(
      `-- --------------------------------------------------------\n` +
      `-- Baseup SQL Dump\n` +
      `-- Host       : ${c.host}:${c.port || 3306}\n` +
      `-- Server     : ${ver.v}\n` +
      `-- Database   : ${db}\n` +
      `-- Dibuat     : ${new Date().toISOString()}\n` +
      `-- --------------------------------------------------------\n\n` +
      `/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;\n` +
      `SET NAMES utf8mb4;\n` +
      `/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;\n` +
      `/*!40103 SET TIME_ZONE='+00:00' */;\n` +
      `/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;\n` +
      `/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;\n` +
      `/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;\n\n`
    );

    if (opt.createDatabase) {
      const [[cdb]] = await conn.query(`SHOW CREATE DATABASE ${qi(db)}`);
      const sql = cdb['Create Database'].replace(/^CREATE DATABASE/i, 'CREATE DATABASE IF NOT EXISTS').replace(/IF NOT EXISTS\s+\/\*!32312 IF NOT EXISTS\*\//i, 'IF NOT EXISTS');
      await w(`${sql};\nUSE ${qi(db)};\n\n`);
    }

    // ----- Tabel: struktur + data -----
    let index = 0;
    for (const t of baseTables) {
      check();
      index++;
      onProgress({ table: t.name, tableIndex: index, tableCount: baseTables.length, rows: 0, estRows: Number(t.est) || 0 });
      const [[ct]] = await conn.query(`SHOW CREATE TABLE ${qi(db)}.${qi(t.name)}`);
      await w(`--\n-- Struktur tabel ${qi(t.name)}\n--\n\n`);
      if (opt.dropTable) await w(`DROP TABLE IF EXISTS ${qi(t.name)};\n`);
      await w(`${ct['Create Table']};\n\n`);

      const [cols] = await conn.query(
        'SELECT COLUMN_NAME AS name, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
        [db, t.name]
      );
      const dataCols = cols.filter((col) => !/VIRTUAL|PERSISTENT|STORED|GENERATED/i.test(col.extra || '')).map((col) => col.name);
      if (!dataCols.length) continue;
      const colList = dataCols.map(qi).join(',');
      const head = `INSERT INTO ${qi(t.name)} (${colList}) VALUES\n`;

      const query = conn.connection.query({ sql: `SELECT ${colList} FROM ${qi(db)}.${qi(t.name)}`, rowsAsArray: true, typeCast });
      let numeric = [];
      query.on('fields', (fields) => { numeric = fields.map((f) => NUMERIC_CODES.has(f.columnType)); });
      const stream = query.stream({ highWaterMark: 500 });

      let batch = [];
      let batchBytes = 0;
      let rows = 0;
      let started = false;
      const flush = async () => {
        if (!batch.length) return;
        await w(head + batch.join(',\n') + ';\n');
        batch = [];
        batchBytes = 0;
      };
      for await (const row of stream) {
        if (!started) {
          started = true;
          await w(`--\n-- Data tabel ${qi(t.name)}\n--\n\nLOCK TABLES ${qi(t.name)} WRITE;\n/*!40000 ALTER TABLE ${qi(t.name)} DISABLE KEYS */;\n`);
        }
        let s = '(';
        for (let i = 0; i < row.length; i++) s += (i ? ',' : '') + formatValue(row[i], numeric[i]);
        s += ')';
        batch.push(s);
        batchBytes += s.length;
        rows++;
        if (batchBytes >= BATCH_BYTES) {
          await flush();
          check();
          onProgress({ table: t.name, tableIndex: index, tableCount: baseTables.length, rows, estRows: Number(t.est) || 0 });
        }
      }
      await flush();
      if (started) await w(`/*!40000 ALTER TABLE ${qi(t.name)} ENABLE KEYS */;\nUNLOCK TABLES;\n\n`);
      onProgress({ table: t.name, tableIndex: index, tableCount: baseTables.length, rows, estRows: rows });
    }

    // ----- View -----
    if (viewRows.length) {
      for (const name of orderViews(viewRows)) {
        check();
        try {
          const [[cv]] = await conn.query(`SHOW CREATE VIEW ${qi(db)}.${qi(name)}`);
          let sql = cv['Create View'];
          if (opt.stripDefiner) sql = stripDefiner(sql);
          await w(`--\n-- View ${qi(name)}\n--\n\n`);
          if (opt.dropTable) await w(`DROP TABLE IF EXISTS ${qi(name)};\nDROP VIEW IF EXISTS ${qi(name)};\n`);
          await w(`${sql};\n\n`);
        } catch (e) {
          await w(`-- PERINGATAN: view ${qi(name)} tidak bisa diambil: ${e.message.replace(/\n/g, ' ')}\n\n`);
        }
      }
    }

    // ----- Trigger -----
    const [triggers] = await conn.query('SELECT TRIGGER_NAME AS name FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?', [db]);
    if (triggers.length) {
      await w(`--\n-- Trigger\n--\n\nDELIMITER ;;\n`);
      for (const tr of triggers) {
        try {
          const [[row]] = await conn.query(`SHOW CREATE TRIGGER ${qi(db)}.${qi(tr.name)}`);
          let sql = row['SQL Original Statement'];
          if (opt.stripDefiner) sql = stripDefiner(sql);
          await w(`DROP TRIGGER IF EXISTS ${qi(tr.name)};;\n${sql};;\n`);
        } catch (e) {
          await w(`-- PERINGATAN: trigger ${qi(tr.name)}: ${e.message.replace(/\n/g, ' ')}\n`);
        }
      }
      await w(`DELIMITER ;\n\n`);
    }

    // ----- Stored procedure & function -----
    const [routines] = await conn.query('SELECT ROUTINE_NAME AS name, ROUTINE_TYPE AS type FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?', [db]);
    if (routines.length) {
      await w(`--\n-- Routine (procedure & function)\n--\n\nDELIMITER ;;\n`);
      for (const r of routines) {
        const kind = r.type === 'FUNCTION' ? 'FUNCTION' : 'PROCEDURE';
        try {
          const [[row]] = await conn.query(`SHOW CREATE ${kind} ${qi(db)}.${qi(r.name)}`);
          let sql = row[kind === 'FUNCTION' ? 'Create Function' : 'Create Procedure'];
          if (!sql) throw new Error('hak akses tidak cukup untuk membaca definisi');
          if (opt.stripDefiner) sql = stripDefiner(sql);
          await w(`DROP ${kind} IF EXISTS ${qi(r.name)};;\n${sql};;\n`);
        } catch (e) {
          await w(`-- PERINGATAN: ${kind.toLowerCase()} ${qi(r.name)}: ${e.message.replace(/\n/g, ' ')}\n`);
        }
      }
      await w(`DELIMITER ;\n\n`);
    }

    // ----- Event -----
    let events = [];
    try {
      [events] = await conn.query('SELECT EVENT_NAME AS name FROM information_schema.EVENTS WHERE EVENT_SCHEMA = ?', [db]);
    } catch {}
    if (events.length) {
      await w(`--\n-- Event\n--\n\nDELIMITER ;;\n`);
      for (const ev of events) {
        try {
          const [[row]] = await conn.query(`SHOW CREATE EVENT ${qi(db)}.${qi(ev.name)}`);
          let sql = row['Create Event'];
          if (opt.stripDefiner) sql = stripDefiner(sql);
          await w(`DROP EVENT IF EXISTS ${qi(ev.name)};;\n${sql};;\n`);
        } catch (e) {
          await w(`-- PERINGATAN: event ${qi(ev.name)}: ${e.message.replace(/\n/g, ' ')}\n`);
        }
      }
      await w(`DELIMITER ;\n\n`);
    }

    await w(
      `/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;\n` +
      `/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;\n` +
      `/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;\n` +
      `/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;\n` +
      `/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;\n\n` +
      `-- Dump selesai: ${new Date().toISOString()}\n`
    );
    await conn.query('COMMIT').catch(() => {});
  } finally {
    signal?.removeEventListener('abort', abort);
    await conn.end().catch(() => conn.destroy());
  }
}

async function dumpWithTool(c, db, writer, opt, onProgress, signal, settings) {
  const exe = findTool('mysqldump', settings.mysqldumpPath);
  if (!exe) throw new Error('mysqldump tidak ditemukan. Atur lokasinya di Pengaturan, atau gunakan engine bawaan.');
  const args = [
    `--host=${c.host || '127.0.0.1'}`, `--port=${Number(c.port) || 3306}`, `--user=${c.user}`,
    '--single-transaction', '--routines', '--triggers', '--events', '--hex-blob',
    '--default-character-set=utf8mb4', '--complete-insert',
    opt.dropTable ? '--add-drop-table' : '--skip-add-drop-table',
  ];
  args.push(...mysqldumpSslArgs(c, exe));
  if (opt.createDatabase) args.push('--databases');
  args.push(db);
  onProgress({ table: '(mysqldump)', tableIndex: 0, tableCount: 0, rows: 0 });
  await pipeTool(exe, args, { MYSQL_PWD: c.password || '' }, writer, {
    signal,
    onBytes: (b) => onProgress({ table: '(mysqldump)', bytes: b }),
  });
}

async function dump(c, db, writer, opt, onProgress, signal, settings) {
  if (opt.engine === 'tool') return dumpWithTool(c, db, writer, opt, onProgress, signal, settings);
  return dumpBuiltin(c, db, writer, opt, onProgress, signal);
}

module.exports = { testConnection, listDatabases, dump, connect, quoteIdent: qi, defaultPort: 3306 };
