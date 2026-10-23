'use strict';
// Instalasi "service" latar belakang di Windows memakai Task Scheduler:
// task berjalan sebagai SYSTEM saat komputer menyala (tanpa perlu login,
// tanpa aplikasi dibuka), otomatis restart bila mati.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const store = require('./core/store');

const TASK_PATH = '\\BaseUp\\';
const TASK_NAME = 'BackupAgent';

function agentCommand(app) {
  // Saat development: electron.exe <folder app> --agent ; saat terpasang: BaseUp.exe --agent
  const exe = process.execPath;
  const args = app.isPackaged ? ['--agent'] : [app.getAppPath(), '--agent'];
  return { exe, args };
}

function ps(script) {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, stdout: String(stdout).trim(), stderr: String(stderr).trim() }));
  });
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Menjalankan skrip PowerShell dengan hak Administrator (muncul dialog UAC).
async function runElevated(body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseup-'));
  const script = path.join(dir, 'task.ps1');
  const result = path.join(dir, 'result.txt');
  fs.writeFileSync(script, `$ErrorActionPreference = 'Stop'\ntry {\n${body}\nSet-Content -Path ${q(result)} -Value 'OK'\n} catch {\nSet-Content -Path ${q(result)} -Value ('ERR: ' + $_.Exception.Message)\n}\n`, 'utf8');
  const r = await ps(`try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${q(script)} ; 'started' } catch { 'cancelled' }`);
  let out = '';
  try { out = fs.readFileSync(result, 'utf8').trim(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  if (r.stdout.includes('cancelled')) return { ok: false, error: 'Dibatalkan oleh pengguna (UAC).' };
  if (out === 'OK') return { ok: true };
  return { ok: false, error: out.replace(/^ERR:\s*/, '') || r.stderr || 'Gagal menjalankan perintah administrator.' };
}

async function status() {
  if (process.platform !== 'win32') return { supported: false, installed: false };
  const r = await ps(`$t = Get-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue; if ($t) { $t.State.ToString() } else { 'NONE' }`);
  const state = r.stdout || 'NONE';
  return { supported: true, installed: state !== 'NONE', state };
}

async function install(app) {
  if (process.platform !== 'win32') return { ok: false, error: 'Hanya didukung di Windows.' };
  const { exe, args } = agentCommand(app);
  const argStr = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  store.ensureDirs();
  const body = `
$action = New-ScheduledTaskAction -Execute ${q(exe)} -Argument ${q(argStr)} -WorkingDirectory ${q(path.dirname(exe))}
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'BaseUp - backup database otomatis di latar belakang' -Force | Out-Null
icacls ${q(store.DATA_DIR)} /grant '*S-1-5-32-545:(OI)(CI)M' /T /Q | Out-Null
Start-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)}
`;
  return runElevated(body);
}

async function uninstall() {
  if (process.platform !== 'win32') return { ok: false, error: 'Hanya didukung di Windows.' };
  const body = `
Stop-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -Confirm:$false
`;
  return runElevated(body);
}

async function restart() {
  const body = `
Stop-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)}
`;
  return runElevated(body);
}

module.exports = { status, install, uninstall, restart };
