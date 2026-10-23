'use strict';
// Deteksi lokasi tool eksternal (mysqldump / pg_dump) dan menjalankannya.
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const EXE = process.platform === 'win32' ? '.exe' : '';

function globDirs(base, pattern, sub) {
  try {
    return fs.readdirSync(base)
      .filter((n) => pattern.test(n))
      .sort()
      .reverse()
      .map((n) => path.join(base, n, sub));
  } catch {
    return [];
  }
}

function candidates(tool) {
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  if (tool === 'mysqldump') {
    return [
      'C:\\xampp\\mysql\\bin',
      ...globDirs('C:\\laragon\\bin\\mysql', /./, 'bin'),
      ...globDirs(path.join(pf, 'MySQL'), /^MySQL Server/i, 'bin'),
      ...globDirs(pf, /^MariaDB/i, 'bin'),
      ...globDirs(pf86, /^MariaDB/i, 'bin'),
      ...globDirs('C:\\wamp64\\bin\\mysql', /./, 'bin'),
      ...globDirs('C:\\wamp64\\bin\\mariadb', /./, 'bin'),
      '/usr/bin', '/usr/local/bin', '/opt/homebrew/bin',
    ];
  }
  return [
    ...globDirs(path.join(pf, 'PostgreSQL'), /^\d/, 'bin'),
    ...globDirs('C:\\laragon\\bin\\postgresql', /./, 'bin'),
    '/usr/bin', '/usr/local/bin', '/opt/homebrew/bin',
  ];
}

function fromPath(tool) {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, [tool], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const first = out.split(/\r?\n/).find(Boolean);
    return first && fs.existsSync(first) ? first : '';
  } catch {
    return '';
  }
}

// tool: 'mysqldump' | 'pg_dump'
function findTool(tool, configured) {
  if (configured && fs.existsSync(configured)) return configured;
  const p = fromPath(tool);
  if (p) return p;
  for (const dir of candidates(tool)) {
    const f = path.join(dir, tool + EXE);
    if (fs.existsSync(f)) return f;
  }
  return '';
}

// Jalankan tool dan alirkan stdout ke writer (dengan backpressure).
function pipeTool(exe, args, env, writer, { signal, onBytes } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { env: { ...process.env, ...env }, windowsHide: true });
    let stderr = '';
    let settled = false;
    const fail = (e) => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      reject(e);
    };
    if (signal) {
      if (signal.aborted) return fail(new Error('Dibatalkan'));
      signal.addEventListener('abort', () => fail(new Error('Dibatalkan')), { once: true });
    }
    child.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 20000) stderr = stderr.slice(-20000); });
    child.on('error', fail);
    (async () => {
      try {
        for await (const chunk of child.stdout) {
          await writer.write(chunk);
          if (onBytes) onBytes(writer.bytes);
        }
      } catch (e) {
        fail(e);
      }
    })();
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      if (code === 0) resolve(stderr);
      else reject(new Error((stderr.trim() || `${path.basename(exe)} keluar dengan kode ${code}`).slice(-2000)));
    });
  });
}

module.exports = { findTool, pipeTool };
