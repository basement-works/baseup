"use strict";
// Jendela utama: dibuat sekali, disembunyikan ke tray saat ditutup (bila diatur).
const path = require("path");
const { BrowserWindow, nativeTheme, shell } = require("electron");
const store = require("../core/store");
const { state } = require("./state");

const SRC = path.join(__dirname, "..");
const ASSETS = path.join(SRC, "..", "assets");

// Warna bilah judul mengikuti tema tampilan (lihat styles.css: --bg).
const TITLEBAR = {
  light: { color: "#ffffff", symbolColor: "#0a0a0a" },
  dark: { color: "#0a0a0b", symbolColor: "#ededed" },
};

let options = {};

// opts: { startHidden, onHide(), onCloseToTray() }
function createWindow(opts = options) {
  options = opts;
  const theme = TITLEBAR[nativeTheme.shouldUseDarkColors ? "dark" : "light"];
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 940,
    minHeight: 600,
    show: false,
    title: "Baseup",
    icon: path.join(ASSETS, "icon.png"),
    backgroundColor: theme.color,
    titleBarStyle: "hidden",
    titleBarOverlay: { ...theme, height: 40 },
    webPreferences: {
      preload: path.join(SRC, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  state.win = win;
  win.setMenu(null);
  win.loadFile(path.join(SRC, "renderer", "index.html"));
  win.once("ready-to-show", () => {
    if (!opts.startHidden) win.show();
  });
  if (opts.onHide) win.on("hide", opts.onHide);
  win.on("close", (e) => {
    if (state.quitting || !store.loadConfig().settings.closeToTray) return;
    e.preventDefault();
    win.hide();
    if (opts.onCloseToTray) opts.onCloseToTray();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  return win;
}

const alive = () => state.win && !state.win.isDestroyed();

function showWindow() {
  if (!alive()) createWindow();
  if (state.win.isMinimized()) state.win.restore();
  state.win.show();
  state.win.focus();
}

// Kirim pesan ke renderer (diabaikan bila jendela sudah tidak ada).
function send(channel, payload) {
  if (alive()) state.win.webContents.send(channel, payload);
}

function setTitleBarTheme(dark) {
  if (!alive()) return;
  const theme = TITLEBAR[dark ? "dark" : "light"];
  try {
    state.win.setTitleBarOverlay(theme);
    state.win.setBackgroundColor(theme.color);
  } catch {}
}

module.exports = { ASSETS, createWindow, showWindow, send, setTitleBarTheme };
