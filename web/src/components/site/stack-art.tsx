/*
  Ilustrasi hero: tumpukan isometrik "exploded" yang bentuknya sama dengan logo.
    - tiga lapisan proses (DUMP → ENCRYPT → VERIFY, dari bawah ke atas) dengan
      bayangan sisi, label yang menempel miring di sisi kiri, dan lampu indikator;
    - lapisan oranye di puncak = backup yang "naik" ke tempat aman, melayang pelan;
    - sumber di kiri dan lokasi simpan di kanan, paket data mengalir di garisnya.

  Animasi CSS murni (globals.css: .stack-*). prefers-reduced-motion: langsung diam
  di posisi akhir.
*/
import type { CSSProperties } from "react"
import { siCloudflare, siGoogledrive, siMysql, siPostgresql, siSynology } from "simple-icons"

const L = 330
const R = 630
const CX = 480
const DY = 86 // 150 × tan(30°)
const K = DY / (CX - L) // kemiringan sisi isometrik

const T = 34 // tebal lapisan
const GAP = 18 // celah antar-lapisan
const Y0 = 206 // tepi kiri/kanan muka atas lapisan teratas
const PLATE = 12
const PLATE_GAP = 36
const PY = Y0 - PLATE_GAP - PLATE

const faceTop = (y: number) => `M${L} ${y} L${CX} ${y - DY} L${R} ${y} L${CX} ${y + DY} Z`
const faceLeft = (y: number, h: number) => `M${L} ${y} L${CX} ${y + DY} L${CX} ${y + DY + h} L${L} ${y + h} Z`
const faceRight = (y: number, h: number) => `M${CX} ${y + DY} L${R} ${y} L${R} ${y + h} L${CX} ${y + DY + h} Z`

// lapisan dari atas ke bawah
const SLABS = [
  { label: "VERIFY", y: Y0 },
  { label: "ENCRYPT", y: Y0 + T + GAP },
  { label: "DUMP", y: Y0 + 2 * (T + GAP) },
]
const ROW_Y = SLABS.map((s) => s.y + T / 2)

const FOLDER = "M4 5h5l2 2.5h9v11.5H4Z"

const SOURCES = [
  { label: "MySQL", path: siMysql.path, y: ROW_Y[0] },
  { label: "PostgreSQL", path: siPostgresql.path, y: ROW_Y[1] },
  { label: "Folders", path: FOLDER, stroke: true, y: ROW_Y[2] },
]
const TARGETS = [
  { label: "NAS · SMB", path: siSynology.path, y: ROW_Y[0] },
  { label: "S3 · R2", path: siCloudflare.path, y: ROW_Y[1] },
  { label: "Google Drive", path: siGoogledrive.path, y: ROW_Y[2] },
]

const VX = R + 70 // label VERIFIED
const VW = 12 + 6 + 8 + 8 * (11 * 0.68) - 11 * 0.08 + 12

const PILL_IN = 180 // ujung kanan label sumber
const PILL_OUT = 780 // ujung kiri label tujuan

// Geist Mono: lebar karakter 0,6em. 11px + letter-spacing 0,08em = 7,48px per huruf.
const MONO = "var(--font-geist-mono), ui-monospace, monospace"
const CH = 11 * 0.6 + 11 * 0.08
const textWidth = (t: string) => t.length * CH - 11 * 0.08 // spasi huruf terakhir tidak terlihat
const PAD = 12
const ICON = 14
const ICON_GAP = 8

const d = (s: number) => ({ animationDelay: `${s}s` }) as CSSProperties

const mix = (pct: number) => `color-mix(in oklab, var(--foreground) ${pct}%, var(--background))`
const brand = (pct: number) => `color-mix(in oklab, var(--brand) ${pct}%, var(--background))`

function Pill({
  x,
  y,
  label,
  path,
  stroke,
  anchor,
  delay,
}: {
  x: number
  y: number
  label: string
  path?: string
  stroke?: boolean
  anchor: "start" | "end"
  delay: number
}) {
  const text = label.toUpperCase()
  const w = PAD + (path ? ICON + ICON_GAP : 0) + textWidth(text) + PAD
  const left = anchor === "end" ? x - w : x
  return (
    <g className="stack-fade" style={d(delay)}>
      <rect x={left} y={y - 13} width={w} height={26} rx={13} fill="var(--background)" stroke="var(--border)" />
      {path ? (
        <g transform={`translate(${left + PAD} ${y - ICON / 2}) scale(${ICON / 24})`}>
          <path
            d={path}
            fill={stroke ? "none" : "var(--muted-foreground)"}
            stroke={stroke ? "var(--muted-foreground)" : undefined}
            strokeWidth={stroke ? 2.4 : undefined}
            strokeLinejoin="round"
          />
        </g>
      ) : null}
      <text
        x={left + PAD + (path ? ICON + ICON_GAP : 0)}
        y={y + 3.8}
        fontSize={11}
        fill="var(--foreground)"
        opacity={0.8}
        style={{ fontFamily: MONO, letterSpacing: "0.08em", fontWeight: 500 }}
      >
        {text}
      </text>
    </g>
  )
}

function Slab({ y, label, index }: { y: number; label: string; index: number }) {
  // label di sisi kiri: koordinat x tetap, y digeser mengikuti kemiringan sisi
  const tx = L + 16
  const ty = y + T / 2 + 4 - K * L
  // lampu di sisi kanan, dekat tepi kanan
  const leds = [44, 30, 16].map((dx) => {
    const x = R - dx
    return { x, y: y + (R - x) * K + T / 2 }
  })
  return (
    <g className="stack-drop" style={d(0.1 + (2 - index) * 0.14)}>
      <g stroke="var(--foreground)" strokeOpacity={0.85} strokeWidth={1.1} strokeLinejoin="round">
        <path d={faceLeft(y, T)} fill={mix(7)} />
        <path d={faceRight(y, T)} fill={mix(13)} />
        <path d={faceTop(y)} fill="var(--background)" />
      </g>
      {/* sapuan cahaya: lapisan "bekerja" bergiliran dari bawah ke atas */}
      <path d={faceTop(y)} fill="var(--brand)" className="stack-scan" style={d(1.6 + (2 - index) * 0.45)} />
      <text
        x={tx}
        y={ty}
        transform={`matrix(1 ${K} 0 1 0 0)`}
        fontSize={10.5}
        fill="var(--foreground)"
        opacity={0.55}
        style={{ fontFamily: MONO, letterSpacing: "0.14em", fontWeight: 500 }}
      >
        {label}
      </text>
      {leds.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={2.4} className="stack-led" style={d(1.6 + (2 - index) * 0.45 + i * 0.08)} />
      ))}
    </g>
  )
}

export function StackArt({ className, label }: { className?: string; label: string }) {
  return (
    <svg
      viewBox="0 60 960 400"
      className={className}
      role="img"
      aria-label={label}
    >
      {/* bayangan lantai */}
      {/* bayangan lantai: belah ketupat isometrik searah alas lapisan, diturunkan sedikit dan dilembutkan */}
      <defs>
        <filter id="stack-shadow-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <path
        d={faceTop(Y0 + 2 * (T + GAP) + T + 16)}
        transform={`translate(30 14)`}
        fill="var(--foreground)"
        opacity={0.13}
        filter="url(#stack-shadow-blur)"
        className="stack-fade"
        style={d(0.3)}
      />

      {/* garis penghubung */}
      <g stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="2 4" opacity={0.6} fill="none">
        {SOURCES.map((s, i) => (
          <path key={s.label} className="stack-fade" style={d(1.0 + i * 0.06)} d={`M${PILL_IN} ${s.y} H${L}`} />
        ))}
        {TARGETS.map((t, i) => (
          <path key={t.label} className="stack-fade" style={d(1.2 + i * 0.06)} d={`M${R} ${t.y} H${PILL_OUT}`} />
        ))}
      </g>
      {/* paket data yang mengalir: masuk dari kiri, keluar ke kanan */}
      <g stroke="var(--brand)" strokeWidth={2.5} strokeLinecap="round" fill="none" className="stack-packets">
        {SOURCES.map((s, i) => (
          <path key={s.label} pathLength={100} className="stack-packet" style={d(1.8 + i * 0.7)} d={`M${PILL_IN + 6} ${s.y} H${L - 6}`} />
        ))}
        {TARGETS.map((t, i) => (
          <path key={t.label} pathLength={100} className="stack-packet" style={d(2.9 + i * 0.7)} d={`M${R + 6} ${t.y} H${PILL_OUT - 6}`} />
        ))}
      </g>

      {/* tiga lapisan, digambar dari bawah agar lapisan atas menutupi */}
      {[...SLABS].reverse().map((s) => (
        <Slab key={s.label} y={s.y} label={s.label} index={SLABS.indexOf(s)} />
      ))}

      {/* titik sambungan di tepi lapisan */}
      <g fill="var(--foreground)">
        {SOURCES.map((p, i) => (
          <circle key={p.label} className="stack-fade" style={d(1.0 + i * 0.06)} cx={L} cy={p.y} r={2.6} />
        ))}
        {TARGETS.map((p, i) => (
          <circle key={p.label} className="stack-fade" style={d(1.2 + i * 0.06)} cx={R} cy={p.y} r={2.6} />
        ))}
      </g>

      {/* lapisan atas (aksen merek): turun, terangkat, lalu melayang */}
      <g className="stack-plate" style={d(0.55)}>
        <g className="stack-float">
          <g stroke="var(--brand)" strokeWidth={1.25} strokeLinejoin="round">
            <path d={faceLeft(PY, PLATE)} fill={brand(55)} />
            <path d={faceRight(PY, PLATE)} fill={brand(75)} />
            <path d={faceTop(PY)} fill={brand(14)} />
          </g>
          {/* kilau tipis di muka atas */}
          <path d={`M${L + 40} ${PY} L${CX} ${PY - DY + 23} L${CX + 20} ${PY - DY + 34} L${L + 60} ${PY + 11} Z`} fill="var(--brand)" opacity={0.12} />

          {/* status di puncak: ikut melayang bersama lapisan agar sambungannya tidak lepas */}
          <path className="stack-fade" style={d(1.5)} d={`M${R} ${PY} L${R + 40} ${PY - 44} H${VX}`} stroke="var(--muted-foreground)" strokeDasharray="2 4" fill="none" opacity={0.6} />
          <g className="stack-fade" style={d(1.55)}>
            <rect x={VX} y={PY - 57} width={VW} height={26} rx={13} fill="var(--background)" stroke="var(--border)" />
            <circle cx={VX + PAD + 3} cy={PY - 44} r={6} fill="var(--success)" opacity={0.2} className="stack-ping" />
            <circle cx={VX + PAD + 3} cy={PY - 44} r={3} fill="var(--success)" />
            <text x={VX + PAD + 6 + ICON_GAP} y={PY - 40.2} fontSize={11} fill="var(--foreground)" opacity={0.8} style={{ fontFamily: MONO, letterSpacing: "0.08em", fontWeight: 500 }}>
              VERIFIED
            </text>
          </g>
        </g>
      </g>

      {/* label */}
      {SOURCES.map((s, i) => (
        <Pill key={s.label} x={PILL_IN} y={s.y} label={s.label} path={s.path} stroke={s.stroke} anchor="end" delay={0.9 + i * 0.06} />
      ))}
      {TARGETS.map((t, i) => (
        <Pill key={t.label} x={PILL_OUT} y={t.y} label={t.label} path={t.path} anchor="start" delay={1.1 + i * 0.06} />
      ))}

    </svg>
  )
}
