"use strict";
// Hook electron-builder: buang file runtime Chromium yang tidak dipakai Baseup
// agar installer lebih kecil. dxcompiler/dxil hanya untuk WebGPU (shader D3D12).
const fs = require("fs");
const path = require("path");

const UNUSED = ["dxcompiler.dll", "dxil.dll"];

exports.default = async function afterPack(ctx) {
  for (const f of UNUSED) {
    const p = path.join(ctx.appOutDir, f);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      console.log(`  • dibuang ${f}`);
    }
  }
};
