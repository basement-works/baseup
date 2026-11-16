"use strict";
// Instalasi "service" latar belakang di Windows memakai Task Scheduler:
// task berjalan sebagai SYSTEM saat komputer menyala (tanpa perlu login,
// tanpa aplikasi dibuka), otomatis restart bila mati.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const store = require("./core/store");

const TASK_PATH = "\\Baseup\\";
const TASK_NAME = "BackupAgent";
const TASK_FULL = `${TASK_PATH}${TASK_NAME}`;

function agentCommand(app) {
  // Saat development: electron.exe <folder app> --agent ; saat terpasang: Baseup.exe --agent
  const exe = process.execPath;
  const args = app.isPackaged ? ["--agent"] : [app.getAppPath(), "--agent"];
  return { exe, args };
}

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (err, stdout, stderr) =>
      resolve({
        ok: !err,
        stdout: String(stdout).trim(),
        stderr: String(stderr).trim(),
      }),
    );
  });
}
const ps = (script) =>
  run("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    script,
  ]);

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// Menjalankan skrip PowerShell dengan hak Administrator (muncul dialog UAC).
async function runElevated(body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "baseup-"));
  const script = path.join(dir, "task.ps1");
  const result = path.join(dir, "result.txt");
  fs.writeFileSync(
    script,
    `$ErrorActionPreference = 'Stop'\ntry {\n${body}\nSet-Content -Path ${q(result)} -Value 'OK'\n} catch {\nSet-Content -Path ${q(result)} -Value ('ERR: ' + $_.Exception.Message)\n}\n`,
    "utf8",
  );
  const r = await ps(
    `try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${q(script)} ; 'started' } catch { 'cancelled' }`,
  );
  let out = "";
  try {
    out = fs.readFileSync(result, "utf8").trim();
  } catch {}
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {}
  if (r.stdout.includes("cancelled"))
    return { ok: false, error: "Dibatalkan oleh pengguna (UAC)." };
  if (out === "OK") return { ok: true };
  return {
    ok: false,
    error:
      out.replace(/^ERR:\s*/, "") ||
      r.stderr ||
      "Gagal menjalankan perintah administrator.",
  };
}

function agentLockAlive() {
  const lock = store.readJson(store.P.lock, null);
  return !!(
    lock &&
    lock.mode === "agent" &&
    Date.now() - (lock.at || 0) < 25000
  );
}

// Status berlapis: task milik SYSTEM kadang tidak terlihat oleh user biasa,
// jadi selain Task Scheduler juga dipakai schtasks dan lock engine.
async function status() {
  if (process.platform !== "win32")
    return { supported: false, installed: false };
  const r = await ps(
    `$t = Get-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue; if ($t) { $t.State.ToString() } else { 'NONE' }`,
  );
  let state = r.stdout || "NONE";
  if (state === "NONE") {
    const s = await run("schtasks.exe", [
      "/Query",
      "/TN",
      TASK_FULL,
      "/FO",
      "CSV",
      "/NH",
    ]);
    if (s.ok && s.stdout)
      state =
        (s.stdout.split(",").pop() || "Ready").replace(/"/g, "") || "Ready";
  }
  const running = agentLockAlive();
  if (state === "NONE" && running) state = "Running";
  return { supported: true, installed: state !== "NONE", running, state };
}

async function install(app) {
  if (process.platform !== "win32")
    return { ok: false, error: "Hanya didukung di Windows." };
  const { exe, args } = agentCommand(app);
  const argStr = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ");
  store.ensureDirs();
  const body = `
$action = New-ScheduledTaskAction -Execute ${q(exe)} -Argument ${q(argStr)} -WorkingDirectory ${q(path.dirname(exe))}
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Baseup by basement. - backup otomatis di latar belakang' -Force | Out-Null
# izinkan user biasa membaca status task (agar aplikasi bisa mendeteksinya)
try {
  $svc = New-Object -ComObject Schedule.Service; $svc.Connect()
  $t = $svc.GetFolder(${q(TASK_PATH.replace(/\\$/, ""))}).GetTask(${q(TASK_NAME)})
  $sd = $t.GetSecurityDescriptor(0xF)
  if ($sd -notmatch '\\(A;;GRGX;;;AU\\)') { $t.SetSecurityDescriptor($sd + '(A;;GRGX;;;AU)', 0) }
} catch {}
icacls ${q(store.DATA_DIR)} /grant '*S-1-5-32-545:(OI)(CI)M' /T /Q | Out-Null
Start-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)}
`;
  return runElevated(body);
}

// Copot service dan hentikan proses agent yang mungkin masih berjalan,
// sehingga aplikasi bisa langsung kembali ke mode tray.
async function uninstall(app) {
  if (process.platform !== "win32")
    return { ok: false, error: "Hanya didukung di Windows." };
  const exe = process.execPath;
  const body = `
Stop-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -Confirm:$false -ErrorAction SilentlyContinue
schtasks.exe /Delete /TN ${q(TASK_FULL)} /F 2>$null | Out-Null
Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq ${q(exe)} -and $_.CommandLine -like '*--agent*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
`;
  const r = await runElevated(body);
  if (r.ok) {
    // lock milik agent yang sudah dihentikan boleh langsung dilepas
    const lock = store.readJson(store.P.lock, null);
    if (lock && lock.mode === "agent") {
      try {
        fs.unlinkSync(store.P.lock);
      } catch {}
    }
  }
  return r;
}

async function restart() {
  const body = `
Stop-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)} -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)}
`;
  return runElevated(body);
}

// Jalankan kembali task service yang berhenti (dipakai setelah pembaruan aplikasi,
// saat agent sengaja dijeda lewat flag update-pending agar file tidak terkunci).
async function resume() {
  if (process.platform !== "win32") return { ok: false, error: "Hanya didukung di Windows." };
  const body = `Start-ScheduledTask -TaskPath ${q(TASK_PATH)} -TaskName ${q(TASK_NAME)}`;
  return runElevated(body);
}

module.exports = { status, install, uninstall, restart, resume };
