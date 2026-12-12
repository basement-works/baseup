import { ImageResponse } from "next/og"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { site } from "@/lib/site"

/*
  Gambar share (Open Graph & Twitter), 1200×630.
  Gaya sama dengan situs: halaman terang berbingkai garis tipis, judul Geist,
  label mono. Font Geist statis (TTF) karena generator gambar tidak mendukung
  font variabel atau woff2.
*/

export const ogSize = { width: 1200, height: 630 }
export const ogAlt = "Back it up with Baseup. Verified database and folder backups for Windows."

// cwd = folder web (build, Vercel) atau root repo (dev dijalankan dari root)
const dir = [join(process.cwd(), "src/fonts/og"), join(process.cwd(), "web/src/fonts/og")].find((d) => existsSync(d)) ?? join(process.cwd(), "src/fonts/og")
const fonts = Promise.all([
  readFile(join(dir, "Geist-SemiBold.ttf")),
  readFile(join(dir, "Geist-Medium.ttf")),
  readFile(join(dir, "GeistMono-Medium.ttf")),
])

const BG = "#ffffff"
const LINE = "#e6e6e3"
const FG = "#0a0a0a"
const MUTED = "#63635f"
const BRAND = "#ff4500"
const OK = "#0f7b3f"

function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <path d="M16 3.25 27.5 9.6 16 15.95 4.5 9.6Z" fill={BRAND} stroke={BRAND} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M4.5 15.4 16 21.75 27.5 15.4" stroke={FG} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 21.4 16 27.75 27.5 21.4" stroke={FG} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export async function renderOg() {
  const [semibold, medium, mono] = await fonts

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: BG, padding: "0 60px", fontFamily: "Geist" }}>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            borderLeft: `1px solid ${LINE}`,
            borderRight: `1px solid ${LINE}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, height: 104, padding: "0 56px", borderBottom: `1px solid ${LINE}` }}>
            <Mark size={40} />
            <div style={{ fontSize: 32, fontWeight: 600, color: FG, letterSpacing: -1.2 }}>Baseup</div>
            <div style={{ display: "flex", marginLeft: "auto", fontFamily: "Geist Mono", fontSize: 18, color: MUTED }}>{`v${site.version} · Windows`}</div>
          </div>

          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 56px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                alignSelf: "flex-start",
                border: `1px solid ${LINE}`,
                borderRadius: 8,
                padding: "8px 14px",
                fontFamily: "Geist Mono",
                fontSize: 18,
                color: MUTED,
              }}
            >
              <div style={{ width: 11, height: 11, borderRadius: 2, background: OK }} />
              last backup / <span style={{ color: FG }}>verified</span>
            </div>
            <div style={{ display: "flex", marginTop: 34, fontSize: 92, fontWeight: 500, color: FG, letterSpacing: -4.6, lineHeight: 1 }}>
              Back it up
            </div>
            <div style={{ display: "flex", fontSize: 92, fontWeight: 500, color: FG, letterSpacing: -4.6, lineHeight: 1.05 }}>
              with&nbsp;<span style={{ color: BRAND }}>Baseup.</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              height: 88,
              padding: "0 56px",
              borderTop: `1px solid ${LINE}`,
              fontFamily: "Geist Mono",
              fontSize: 19,
              color: MUTED,
              gap: 28,
            }}
          >
            <span>MySQL</span>
            <span>PostgreSQL</span>
            <span>SQLite</span>
            <span>Folders</span>
            <span style={{ marginLeft: "auto", color: FG }}>Verified after every run</span>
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
