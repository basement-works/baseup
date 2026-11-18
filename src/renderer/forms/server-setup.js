"use strict";
// Skrip PowerShell untuk menyiapkan akun & folder share Baseup di server.
/* global api, S, $, esc, I, render, refresh, toast, cfg, openModal, closeModal, topModal, confirmBox, head, emptyState, cell, fmtBytes, shortPath, pad, safeName */

// ====================================================================
// "Siapkan server": skrip PowerShell untuk dijalankan sekali di server
// (sebagai Administrator) yang membuat akun khusus Baseup + folder share
// dengan izin tulis. Membuat user di server tidak bisa dilakukan dari jauh
// lewat SMB, jadi skrip ini dijalankan langsung di server.
// ====================================================================
function genPassword(len = 18) {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!#%*-_=+?"];
  const all = sets.join("");
  const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const chars = sets.map((s) => s[rnd(s.length)]);
  while (chars.length < len) chars.push(all[rnd(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;

function serverScript(o, host) {
  return [
    "# ============================================================",
    "#  Baseup by Basement Works - Siapkan server untuk menerima backup",
    `#  Jalankan di SERVER ${host} lewat PowerShell "Run as administrator".`,
    "# ============================================================",
    "$ErrorActionPreference = 'Stop'",
    `$User   = ${psq(o.user)}`,
    `$Pass   = ${psq(o.password)}`,
    `$Folder = ${psq(o.folder)}`,
    `$Share  = ${psq(o.share)}`,
    "",
    "# 1. Akun lokal khusus Baseup (password tidak kedaluwarsa)",
    "if (Get-Command New-LocalUser -ErrorAction SilentlyContinue) {",
    "  $sec = ConvertTo-SecureString $Pass -AsPlainText -Force",
    "  if (Get-LocalUser -Name $User -ErrorAction SilentlyContinue) { Set-LocalUser -Name $User -Password $sec -PasswordNeverExpires $true }",
    "  else { New-LocalUser -Name $User -Password $sec -PasswordNeverExpires -AccountNeverExpires -Description 'Akun Baseup untuk menyimpan backup' | Out-Null }",
    "} else {",
    "  net user $User $Pass /add /expires:never 2>$null; if ($LASTEXITCODE -ne 0) { net user $User $Pass | Out-Null }",
    "  wmic useraccount where \"name='$User'\" set PasswordExpires=false | Out-Null",
    "}",
    "",
    "# 2. Folder tujuan + izin ubah (modify) untuk akun tersebut",
    "New-Item -ItemType Directory -Force -Path $Folder | Out-Null",
    'icacls $Folder /grant "${User}:(OI)(CI)M" | Out-Null',
    "",
    "# 3. Share jaringan: hanya akun ini yang diberi akses penuh",
    "if (Get-SmbShare -Name $Share -ErrorAction SilentlyContinue) { Grant-SmbShareAccess -Name $Share -AccountName $User -AccessRight Full -Force | Out-Null }",
    "else { New-SmbShare -Name $Share -Path $Folder -FullAccess $User -Description 'Tujuan backup Baseup' | Out-Null }",
    ...(o.admin
      ? ["", "# 4. Tambahkan ke grup Administrators (opsional)", "try { Add-LocalGroupMember -SID 'S-1-5-32-544' -Member $User -ErrorAction Stop } catch { if ($_.Exception.Message -notmatch 'already|sudah') { throw } }"]
      : []),
    ...(o.tokenPolicy
      ? [
          "",
          "# 5. Izinkan akun administrator lokal membuka partisi (C$, D$, ...) lewat jaringan (opsional)",
          "New-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System' -Name 'LocalAccountTokenFilterPolicy' -Value 1 -PropertyType DWord -Force | Out-Null",
        ]
      : []),
    "",
    "Write-Host ''",
    "Write-Host 'Selesai! Server siap menerima backup Baseup.' -ForegroundColor Green",
    `Write-Host "  Folder share : \\\\${host}\\$Share"`,
    'Write-Host "  Username     : $User"',
    "",
  ].join("\r\n");
}

function openServerSetup(target, onDone) {
  const host = String((target && target.host) || "").replace(/^\\+/, "");
  const st = { o: { user: "baseup", password: genPassword(), folder: "D:\\Baseup Backup", share: "BaseupBackup", admin: false, tokenPolicy: false }, applying: false };
  const m = {
    state: st,
    render() {
      const o = st.o;
      const script = serverScript(o, host || "SERVER");
      return `<div class="modal lg">
        <div class="m-h"><div class="grow"><h2>Siapkan server ${esc(host)}</h2><p>Buat akun & folder share khusus Baseup di server. Ini cara paling aman dan andal, tanpa perlu membuka partisi admin.</p></div><button class="btn sm icon ghost" data-act="modal-close">${I("x", "s")}</button></div>
        <div class="m-b">
          <div class="setup-step"><span class="n">1</span><div class="grow">
            <div class="lbl">Atur akun & folder</div>
            <div class="row" style="margin-top:8px"><div class="field"><label>Username baru</label><input class="input mono" data-bind="o.user" value="${esc(o.user)}"/></div>
              <div class="field"><label>Password</label><div class="ig"><input class="input mono" data-bind="o.password" value="${esc(o.password)}"/><button class="btn icon" data-act="ss-gen" title="Buat password acak">${I("refresh", "s")}</button></div></div></div>
            <div class="row"><div class="field"><label>Folder di server (partisi tujuan)</label><input class="input mono" data-bind="o.folder" value="${esc(o.folder)}" placeholder="D:\\Baseup Backup"/><div class="hint">Mis. <span class="mono">E:\\Backup</span> untuk menyimpan di partisi E.</div></div>
              <div class="field"><label>Nama share</label><input class="input mono" data-bind="o.share" value="${esc(o.share)}"/><div class="hint">Diakses sebagai <span class="mono">\\\\${esc(host)}\\${esc(o.share)}</span></div></div></div>
            <div class="opt"><div class="grow"><div class="t">Jadikan administrator</div><div class="s">Tidak diperlukan untuk backup. Aktifkan hanya bila akun ini juga dipakai untuk hal lain.</div></div><label class="sw"><input type="checkbox" data-bind="o.admin" ${o.admin ? "checked" : ""}/><span></span></label></div>
            <div class="opt"><div class="grow"><div class="t">Izinkan admin lokal membuka partisi (C$, D$, …)</div><div class="s">Menonaktifkan pembatasan UAC jarak jauh (LocalAccountTokenFilterPolicy). Mengurangi keamanan server, jadi pakai hanya bila benar-benar perlu.</div></div><label class="sw"><input type="checkbox" data-bind="o.tokenPolicy" ${o.tokenPolicy ? "checked" : ""}/><span></span></label></div>
          </div></div>
          <div class="setup-step"><span class="n">2</span><div class="grow">
            <div class="lbl">Jalankan skrip ini di server</div>
            <div class="hint" style="margin:2px 0 8px">Di server: Start → ketik <b>PowerShell</b> → klik kanan → <b>Run as administrator</b> → tempel skrip → Enter.</div>
            <pre class="script mono sel">${esc(script)}</pre>
            <div class="ig" style="margin-top:8px"><button class="btn sm" data-act="ss-copy">${I("copy", "xs")}Salin skrip</button><button class="btn sm" data-act="ss-save">${I("file", "xs")}Simpan sebagai .ps1</button></div>
          </div></div>
          <div class="setup-step"><span class="n">3</span><div class="grow">
            <div class="lbl">Gunakan akun ini di Baseup</div>
            <div class="hint">Setelah skrip selesai, klik tombol di bawah: lokasi <b>${esc((target && target.name) || host)}</b> akan login dengan akun <span class="mono">${esc(o.user)}</span> dan langsung membuka folder share.</div>
          </div></div>
        </div>
        <div class="m-f"><span class="grow"></span>
          <button class="btn ghost" data-act="modal-close">Tutup</button>
          <button class="btn pri" data-act="ss-apply" ${st.applying || !target || !target.id ? "disabled" : ""}>${st.applying ? `<span class="spin"></span>` : I("check", "s")}Skrip sudah dijalankan, gunakan akun ini</button>
        </div></div>`;
    },
    actions: {
      "ss-gen"() {
        st.o.password = genPassword();
        render();
      },
      async "ss-copy"() {
        await api.copyText(serverScript(st.o, host || "SERVER"));
        toast("Skrip disalin. Tempel di PowerShell server.");
      },
      async "ss-save"() {
        const p = await api.saveTextFile({ defaultName: `baseup-siapkan-${host || "server"}.ps1`, content: "\ufeff" + serverScript(st.o, host || "SERVER"), title: "Simpan skrip" });
        if (p) toast(`Disimpan: ${p}`);
      },
      async "ss-apply"() {
        st.applying = true;
        render();
        try {
          await api.saveTarget({ ...target, user: st.o.user, domain: "", password: st.o.password });
          await refresh();
          const share = `\\\\${host}\\${st.o.share}`;
          const r = await api.testTarget({ targetId: target.id }).catch((e) => ({ error: e.message }));
          closeModal();
          if (r.error) toast(`Akun disimpan, tapi tes gagal: ${r.error}`, "err");
          else toast(`Terhubung sebagai ${st.o.user}`);
          if (onDone) onDone({ share });
        } catch (e) {
          st.applying = false;
          render();
          toast(e.message, "err");
        }
      },
    },
  };
  openModal(m);
}
