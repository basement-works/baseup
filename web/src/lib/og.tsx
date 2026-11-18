import { ImageResponse } from "next/og"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { site } from "@/lib/site"

/*
  Gambar share (Open Graph & Twitter), 1200×630.
  Gaya sama dengan situs: panel gelap bercelah 6px, judul Geist, engine dengan
  lima langkah terverifikasi. Font Geist statis (TTF) karena generator gambar
  tidak mendukung font variabel atau woff2.
*/

export const ogSize = { width: 1200, height: 630 }
export const ogAlt = "Baseup: backups that run themselves, and prove they restore. Desktop app for Windows."

// cwd = folder web (build, Vercel) atau root repo (dev dijalankan dari root)
const dir = [join(process.cwd(), "src/fonts/og"), join(process.cwd(), "web/src/fonts/og")].find((d) => existsSync(d)) ?? join(process.cwd(), "src/fonts/og")
const fonts = Promise.all([
  readFile(join(dir, "Geist-SemiBold.ttf")),
  readFile(join(dir, "Geist-Medium.ttf")),
  readFile(join(dir, "GeistMono-Medium.ttf")),
])

const BG = "#0e0e0e"
const PANEL = "#161616"
const PANEL_2 = "#1e1e1e"
const LINE = "#2c2c2c"
const FG = "#f2f2f2"
const MUTED = "#a8a8a8"
const DIM = "#6f6f6f"
const ACCENT = "#ff4500"

const STEPS: [string, string][] = [
  ["Dump", "3 sources"],
  ["Compress", "1,283 files"],
  ["Encrypt", "AES-256"],
  ["Ship", "3 targets"],
  ["Verify", "CRC 1,283/1,283"],
]

function Mark({ size }: { size: number }) {
  const w = Math.round((size * 152) / 192)
  return (
    <svg width={w} height={size} viewBox="52 32 152 192">
      <path d="M52 58A76 26 0 1 1 204 58A76 26 0 1 1 52 58Z" fill={ACCENT} />
      <path d="M52 86A76 26 0 0 0 204 86V136A76 26 0 0 1 52 136Z" fill="#eceae6" />
      <path d="M52 148A76 26 0 0 0 204 148V198A76 26 0 0 1 52 198Z" fill="#eceae6" />
    </svg>
  )
}

export async function renderOg() {
  const [semibold, medium, mono] = await fonts
  const label = { fontFamily: "Geist Mono", fontSize: 18, letterSpacing: 1.5, textTransform: "uppercase" as const }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: BG, padding: 8, gap: 6, fontFamily: "Geist" }}>
        {/* kiri: identitas + judul */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", background: PANEL, padding: "52px 56px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ width: 64, height: 64, background: "#1d1f23", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Mark size={38} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 34, fontWeight: 600, color: FG, letterSpacing: -1 }}>Baseup</div>
              <div style={{ ...label, fontSize: 15, color: DIM }}>by Basement Works</div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 66, fontWeight: 600, color: FG, letterSpacing: -2.6, lineHeight: 1.02 }}>Backups that run themselves.</div>
            <div style={{ fontSize: 66, fontWeight: 600, color: MUTED, letterSpacing: -2.6, lineHeight: 1.02 }}>And prove they restore.</div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, ...label, color: MUTED }}>
            <div style={{ display: "flex", background: ACCENT, color: "#fff8f2", padding: "4px 8px", fontSize: 15 }}>Windows</div>
            MySQL · PostgreSQL · SQLite · folders
          </div>
        </div>

        {/* kanan: engine */}
        <div style={{ width: 400, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 56, background: PANEL_2, padding: "0 24px", ...label, fontSize: 16, color: FG }}>
            Baseup engine
            <span style={{ color: DIM }}>v{site.version}</span>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", background: PANEL, padding: "26px 24px 24px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
              <span style={{ fontSize: 22, fontWeight: 600, color: FG }}>Job #0428</span>
              <span style={{ fontFamily: "Geist Mono", fontSize: 15, color: DIM }}>daily 02:00</span>
            </div>
            {STEPS.map(([k, v]) => (
              <div key={k} style={{ display: "flex", alignItems: "center", gap: 16, height: 52, borderTop: `1px solid ${LINE}` }}>
                <div style={{ width: 12, height: 12, background: ACCENT }} />
                <span style={{ fontSize: 21, fontWeight: 500, color: FG }}>{k}</span>
                <span style={{ marginLeft: "auto", fontFamily: "Geist Mono", fontSize: 16, color: MUTED }}>{v}</span>
              </div>
            ))}
            <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", ...label, fontSize: 15, color: ACCENT }}>
                Done. Verified.
                <span style={{ color: DIM }}>100%</span>
              </div>
              <div style={{ height: 6, background: ACCENT, display: "flex" }} />
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...ogSize,
      fonts: [
        { name: "Geist", data: semibold, weight: 600, style: "normal" },
        { name: "Geist", data: medium, weight: 500, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 500, style: "normal" },
      ],
    },
  )
}
