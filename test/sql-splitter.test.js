"use strict";
// Pemecah pernyataan SQL untuk restore.
const { test } = require("node:test");
const assert = require("node:assert");
const { isolate, core } = require("./helpers");

isolate("splitter");
const { SqlSplitter } = core("restore");

const DUMP = `-- komentar; dengan titik koma
/*!40101 SET NAMES utf8mb4 */;
CREATE DATABASE IF NOT EXISTS \`toko\` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;
USE \`toko\`;
# komentar hash; masih komentar
CREATE TABLE \`a;b\` (\`x\` text) /* ; di komentar */;
INSERT INTO \`a;b\` VALUES ('it\\'s; ok'),("dua \\" ; kutip"),('back\\\\slash;'),('baris\nbaru;');
DELIMITER ;;
CREATE TRIGGER t1 BEFORE INSERT ON \`a;b\` FOR EACH ROW BEGIN SET NEW.x = CONCAT(NEW.x, ';'); END;;
DELIMITER ;
SELECT 1;
-- Dump selesai: x
`;

const splitAll = (text, opts) => {
  const s = new SqlSplitter(opts);
  return [...s.push(text), ...s.end()];
};

test("MySQL: kutipan, komentar, DELIMITER, dan trigger", () => {
  const st = splitAll(DUMP);
  assert.equal(st.length, 7, st.map((x) => x.sql.slice(0, 30)).join(" | "));
  assert.ok(st[4].sql.includes("'it\\'s; ok'") && st[4].sql.includes("'baris\nbaru;'"));
  assert.ok(st[5].compound && /END$/.test(st[5].sql) && st[5].sql.includes("CONCAT(NEW.x, ';')"));
  assert.ok(!st.some((x) => /^-- Dump selesai/.test(x.sql)), "pernyataan berisi komentar saja dilewati");
});

test("hasil identik walau data datang per potongan acak", () => {
  const whole = splitAll(DUMP);
  for (let trial = 0; trial < 300; trial++) {
    const s = new SqlSplitter();
    const got = [];
    for (let i = 0; i < DUMP.length; ) {
      const n = 1 + Math.floor(Math.random() * 7);
      got.push(...s.push(DUMP.slice(i, i + n)));
      i += n;
    }
    got.push(...s.end());
    assert.deepEqual(got, whole);
  }
});

test("SQLite: backslash bukan escape, titik koma di badan trigger tidak memecah", () => {
  const st = splitAll("INSERT INTO t VALUES ('C:\\');\nCREATE TRIGGER tg AFTER INSERT ON t BEGIN INSERT INTO log VALUES ('a;b'); UPDATE x SET y=1; END;\nSELECT 2;", { sqlite: true });
  assert.equal(st.length, 3);
  assert.equal(st[0].sql, "INSERT INTO t VALUES ('C:\\')");
  assert.match(st[1].sql, /UPDATE x SET y=1; END$/);
});
