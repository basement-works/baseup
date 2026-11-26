"use strict";
/* global api, S, esc, I, go, settings, cfg, closePop, ACTIONS */
// Tur pengenalan (onboarding): kartu sambutan, lalu sorotan beranimasi yang
// berpindah dari satu menu ke menu berikutnya sambil menjelaskan fungsinya dan
// langkah pemakaiannya. Muncul otomatis sekali di instalasi baru; bisa dibuka
// lagi lewat tombol bantuan (?) di bilah atas atau dari Pengaturan.

const TOUR_STEPS = [
  { kind: "welcome" },
  {
    sel: '#nav [data-id="overview"]',
    page: "overview",
    icon: "home",
    title: "Ringkasan",
    body: "Pusat kendali. Jadwal berikutnya, backup yang lagi jalan, dan apa pun yang butuh perhatianmu.",
    how: ["Pastikan semua jadwal masih hijau", "Ada yang merah? Klik untuk lihat penyebabnya"],
  },
  {
    sel: '#nav [data-id="connections"]',
    page: "connections",
    icon: "plug",
    title: "Sumber database",
    body: "Daftarkan database yang mau diamankan: MySQL, MariaDB, PostgreSQL, atau SQLite.",
    how: ["Klik Koneksi baru", "Isi host, user, password (atau pilih file SQLite)", "Tes koneksi, lalu Simpan"],
  },
  {
    sel: '#nav [data-id="targets"]',
    page: "targets",
    icon: "hdd",
    title: "Lokasi simpan",
    body: "Tujuan akhir backup. Bawaannya komputer ini, tapi bisa juga server kantor, SFTP, S3, Google Drive, atau OneDrive.",
    how: ["Klik Lokasi baru, pilih jenisnya", "Google Drive / OneDrive? Klik Hubungkan akun", "Pilih folder tujuan langsung dari wizard jadwal"],
  },
  {
    sel: '#nav [data-id="db"]',
    page: "db",
    icon: "db",
    title: "Backup database",
    body: "Jadwal otomatis yang menghasilkan file .sql utuh, struktur plus data. Satu database atau semuanya sekaligus.",
    how: ["Klik Jadwal baru", "Pilih koneksi dan database", "Atur jadwal: harian, mingguan, interval…", "Pilih lokasi simpan & retensi, lalu Simpan"],
  },
  {
    sel: '#nav [data-id="files"]',
    page: "files",
    icon: "folder",
    title: "Backup folder & file",
    body: "Amankan folder aplikasi seperti htdocs XAMPP atau folder upload. Jadi arsip ZIP bertanggal, atau mirror 1:1.",
    how: ["Klik Jadwal baru", "Tambah folder sumber dan pengecualian", "Pilih Arsip ZIP atau Mirror, lalu atur jadwal"],
  },
  {
    sel: '#nav [data-id="history"]',
    page: "history",
    icon: "history",
    title: "Riwayat",
    body: "Semua backup tercatat: lokasi file, ukuran, durasi, hasil verifikasi, dan alasannya kalau gagal.",
    how: ["Klik baris untuk detail per database / folder", "Pakai Verifikasi untuk memeriksa ulang file lama"],
  },
  {
    sel: "#topbar .bell",
    icon: "bell",
    title: "Notifikasi",
    body: "Kabar baik dan kabar buruk: backup sukses atau gagal, koneksi putus, jadwal terlewat, disk hampir penuh.",
    how: ["Klik lonceng untuk lihat semuanya", "Atur notifikasi Windows di Pengaturan"],
  },
  {
    sel: "#side-foot .nav button",
    page: "settings",
    icon: "settings",
    title: "Pengaturan",
    body: "Atur cara Baseup bekerja: di tray atau sebagai Service Windows (jalan tanpa login), password aplikasi, dan tema.",
    how: ["Di server? Pasang Service Windows", "Pasang password supaya aplikasi terkunci saat dibuka"],
  },
  { kind: "finish" },
];

const Tour = {
  i: 0,
  root: null,

  // Tampil otomatis sekali, hanya di instalasi yang masih kosong.
  maybeAuto() {
    const s = settings();
    if (s.tourDone || cfg().jobs.length || cfg().connections.length) return;
    setTimeout(() => Tour.start(), 600);
  },

  start(at = 0) {
    if (Tour.root) Tour.close(false);
    if (typeof closePop === "function" && S.pop) closePop();
    Tour.prevPage = S.page;
    Tour.i = at;
    const root = document.createElement("div");
    root.className = "tour";
    root.innerHTML = `<div class="tour-shade"></div><div class="tour-spot"></div><div class="tour-card" role="dialog" aria-live="polite"></div>`;
    document.body.appendChild(root);
    Tour.root = root;
    root.addEventListener("click", Tour.onClick);
    document.addEventListener("keydown", Tour.onKey, true);
    window.addEventListener("resize", Tour.place);
    requestAnimationFrame(() => root.classList.add("on"));
    Tour.show();
  },

  close(done = true) {
    const root = Tour.root;
    if (!root) return;
    Tour.root = null;
    document.removeEventListener("keydown", Tour.onKey, true);
    window.removeEventListener("resize", Tour.place);
    root.classList.remove("on");
    setTimeout(() => root.remove(), 260);
    if (done && !settings().tourDone) api.saveSettings({ tourDone: true }).catch(() => {});
  },

  step() {
    return TOUR_STEPS[Tour.i];
  },

  show() {
    const st = Tour.step();
    const card = Tour.root.querySelector(".tour-card");
    const center = st.kind === "welcome" || st.kind === "finish";
    Tour.root.classList.toggle("center", center);
    if (st.page && S.page !== st.page) go(st.page);
    card.classList.remove("swap");
    void card.offsetWidth; // ulangi animasi masuk kartu
    card.classList.add("swap");
    card.innerHTML = center ? Tour.centerHtml(st) : Tour.stepHtml(st);
    Tour.place();
    const btn = card.querySelector("[data-tour=next]");
    if (btn) btn.focus({ preventScroll: true });
  },

  // Jumlah langkah sorotan (tanpa kartu sambutan & penutup)
  spots: TOUR_STEPS.filter((s) => !s.kind).length,

  dots() {
    const n = Tour.i; // langkah sorotan ke-n (1-based karena indeks 0 = sambutan)
    return `<div class="tour-dots">${Array.from({ length: Tour.spots }, (_, k) => `<span class="${k + 1 === n ? "on" : k + 1 < n ? "past" : ""}"></span>`).join("")}</div>`;
  },

  stepHtml(st) {
    return `
      <div class="tour-h"><span class="tour-ic">${I(st.icon, "s")}</span><div class="grow"><div class="tour-k">Langkah ${Tour.i} dari ${Tour.spots}</div><h3>${esc(st.title)}</h3></div>
        <button class="btn xs icon ghost" data-tour="skip" title="Tutup tur (Esc)">${I("x", "s")}</button></div>
      <p>${esc(st.body)}</p>
      <div class="tour-how"><div class="tour-k">Cara pakai</div><ol>${st.how.map((h, k) => `<li style="--d:${120 + k * 70}ms">${esc(h)}</li>`).join("")}</ol></div>
      <div class="tour-f">${Tour.dots()}<span class="grow"></span>
        <button class="btn sm ghost" data-tour="back">Kembali</button>
        <button class="btn sm pri" data-tour="next">${Tour.i === Tour.spots ? "Selesai" : "Lanjut"}${I("right", "xs")}</button></div>`;
  },

  centerHtml(st) {
    if (st.kind === "welcome") {
      return `
        ${Tour.art()}
        <h2>Kenalan dulu sama Baseup</h2>
        <p>Baseup mem-backup database dan folder sesuai jadwal, lalu menyimpannya di komputer ini, server kantor, atau cloud. Tur ini cuma satu menit.</p>
        <div class="tour-flow"><span>${I("db", "s")}Pilih sumber</span>${I("right", "xs")}<span>${I("clock", "s")}Atur jadwal</span>${I("right", "xs")}<span>${I("hdd", "s")}Beres</span></div>
        <div class="tour-f c"><button class="btn ghost" data-tour="skip">Lewati</button><button class="btn pri" data-tour="next">Mulai tur${I("right", "xs")}</button></div>`;
    }
    return `
      <div class="tour-done">${I("check")}</div>
      <h2>Siap tempur.</h2>
      <p>Mulai dari sumber yang mau diamankan. Checklist <b>Mulai cepat</b> di Ringkasan menemanimu sampai backup pertama sukses. Lupa sesuatu? Tombol <b>?</b> di kanan atas membuka tur ini lagi.</p>
      <div class="tour-f c"><button class="btn ghost" data-tour="end">Nanti saja</button>
        <button class="btn" data-tour="files">${I("folder", "s")}Backup folder</button>
        <button class="btn pri" data-tour="db">${I("db", "s")}Backup database</button></div>`;
  },

  // Ilustrasi beranimasi: data mengalir dari database ke lokasi simpan.
  art() {
    return `<div class="tour-art" aria-hidden="true">
      <div class="ta-node">${I("db")}</div>
      <div class="ta-line"><i></i><i></i><i></i></div>
      <div class="ta-node logo"><img src="../../assets/logo.svg" alt=""/></div>
      <div class="ta-line"><i></i><i></i><i></i></div>
      <div class="ta-node">${I("cloud")}</div>
    </div>`;
  },

  // Posisi sorotan & kartu mengikuti elemen yang dijelaskan.
  place() {
    if (!Tour.root) return;
    const st = Tour.step();
    const spot = Tour.root.querySelector(".tour-spot");
    const card = Tour.root.querySelector(".tour-card");
    const el = st.sel && document.querySelector(st.sel);
    if (!el) {
      spot.style.cssText = `left:${innerWidth / 2}px;top:${innerHeight / 2}px;width:0;height:0;opacity:0`;
      card.style.left = card.style.top = "";
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = 5;
    spot.style.cssText = `left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + pad * 2}px;height:${r.height + pad * 2}px;opacity:1`;
    const cw = card.offsetWidth || 360;
    const ch = card.offsetHeight || 260;
    const m = 14;
    let left;
    let top;
    if (r.right + m + cw < innerWidth - 12 && r.left < innerWidth / 2) {
      left = r.right + m + 4; // di kanan menu sidebar
      top = r.top + r.height / 2 - 40;
    } else {
      left = r.right - cw; // di bawah tombol bilah atas
      top = r.bottom + m;
    }
    card.style.left = `${Math.max(12, Math.min(left, innerWidth - cw - 12))}px`;
    card.style.top = `${Math.max(12, Math.min(top, innerHeight - ch - 12))}px`;
  },

  go(d) {
    const n = Tour.i + d;
    if (n < 0) return;
    if (n >= TOUR_STEPS.length) return Tour.close();
    Tour.i = n;
    Tour.show();
  },

  onClick(e) {
    const b = e.target.closest("[data-tour]");
    if (!b) return;
    e.stopPropagation();
    const a = b.dataset.tour;
    if (a === "next") Tour.go(1);
    if (a === "back") Tour.go(-1);
    if (a === "skip") Tour.close();
    if (a === "end" || a === "db" || a === "files") {
      Tour.close();
      go("overview");
      if (a === "db") ACTIONS["new-db"]();
      if (a === "files") ACTIONS["new-files"]();
    }
  },

  onKey(e) {
    if (!Tour.root) return;
    if (["Escape", "ArrowRight", "ArrowLeft", "Enter", "F5"].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (e.key === "Escape") Tour.close();
    if (e.key === "ArrowRight" || e.key === "Enter") Tour.go(1);
    if (e.key === "ArrowLeft") Tour.go(-1);
  },
};

window.Tour = Tour;
