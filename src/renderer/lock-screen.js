"use strict";
// Layar kunci (password aplikasi).
/* global api, S, $, esc, I, render, refresh, toast, go, cfg, settings, ACTIONS, CHANGE_FN */

// ====================================================================
// Layar kunci
// ====================================================================
function showLock(st) {
  S.locked = true;
  S.lockTheme = st.theme;
  applyTheme();
  const input = $("#lock-pw");
  const err = $("#lock-err");
  const go = $("#lock-go");
  $("#lock").hidden = false;
  input.focus();
  window.addEventListener("focus", () => input.focus());

  const hold = (ms) => {
    const until = Date.now() + ms;
    input.disabled = go.disabled = true;
    const tick = () => {
      const left = Math.ceil((until - Date.now()) / 1000);
      if (left > 0) {
        err.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${left} detik.`;
        return setTimeout(tick, 500);
      }
      err.textContent = "";
      input.disabled = go.disabled = false;
      input.focus();
    };
    tick();
  };

  $("#lock-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!input.value || go.disabled) return;
    go.disabled = true;
    const r = await api.unlock({ password: input.value });
    go.disabled = false;
    if (r.ok) {
      input.value = "";
      S.locked = false;
      await start();
      $("#lock").hidden = true;
      return;
    }
    input.value = "";
    input.focus();
    // Geleng singkat: umpan balik "salah" yang terasa tanpa harus membaca teks
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      input.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    }
    if (r.waitMs) hold(r.waitMs);
    else err.textContent = "Password salah. Coba lagi.";
  });
}
