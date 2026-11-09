"use strict";
// Notifikasi Windows. Event ditulis engine ke events.jsonl (baik oleh aplikasi
// ini maupun oleh Service Windows); modul ini memantau file itu lalu menampilkan
// notifikasi sesuai pengaturan, dan memberi tahu renderer ada data baru.
const path = require("path");
const { Notification } = require("electron");
const store = require("../core/store");
const { ASSETS, showWindow, send } = require("./window");

const POLL_MS = 2000;

function notify(title, body, onClick) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: path.join(ASSETS, "icon.png"), silent: false });
  n.on("click", () => {
    showWindow();
    if (onClick) onClick();
  });
  n.show();
}

// mode: "all" | "failure" | "none"
const shouldNotify = (mode, ev) => mode === "all" || (mode === "failure" && (ev.level === "error" || ev.level === "warning"));

function watchEvents() {
  let lastId = (store.readEvents(1)[0] || {}).id || null;
  let lastHistory = store.mtime(store.P.history);
  setInterval(() => {
    const items = store.readEvents(30);
    if (items.length && items[0].id !== lastId) {
      const seen = items.findIndex((it) => it.id === lastId);
      const fresh = (seen < 0 ? items : items.slice(0, seen)).reverse();
      lastId = items[0].id;
      const mode = store.loadConfig().settings.notify;
      for (const ev of fresh) if (shouldNotify(mode, ev)) notify(ev.title, ev.body || "", () => send("open-event", ev));
      send("events-updated");
    }
    const m = store.mtime(store.P.history);
    if (m !== lastHistory) {
      lastHistory = m;
      send("history-updated");
    }
  }, POLL_MS);
}

module.exports = { notify, watchEvents };
