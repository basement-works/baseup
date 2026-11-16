"use strict";
// Titik mulai renderer; dimuat paling akhir setelah semua halaman & aksi terdaftar.
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Boot
// ====================================================================
(async function boot() {
  api.on("lock-changed", () => location.reload()); // buang semua data dari memori tampilan
  const st = await api.lockState();
  if (st.locked) showLock(st);
  else await start();
})();

async function start() {
  S.update = await api.updateStatus().catch(() => null);
  api.on("update-status", (u) => {
    S.update = u;
    render();
  });
  await Promise.all([loadHistory(), loadEvents()]);
  await refresh();
  setInterval(refresh, 1000);
  setInterval(() => {
    if (S.page === "settings" && !topModal())
      api
        .serviceStatus()
        .then((s) => {
          S.service = s;
        })
        .catch(() => {});
  }, 8000);
  api.on("history-updated", async () => {
    await loadHistory();
    render();
  });
  api.on("events-updated", async () => {
    await loadEvents();
    render();
  });
  api.on("open-event", (ev) => {
    if (ev.runId) S.ui.expanded[ev.runId] = true;
    go(ev.kind === "connection" ? "connections" : ev.runId ? "history" : "overview");
  });
  if (window.Tour) Tour.maybeAuto();
}
