"use client"

import * as React from "react"
import {
  siBackblaze,
  siCloudflare,
  siDigitalocean,
  siGoogledrive,
  siMariadb,
  siMinio,
  siMysql,
  siPostgresql,
  siSqlite,
  siSynology,
  siWasabi,
  type SimpleIcon,
} from "simple-icons"
import { cn } from "@/lib/utils"

/*
  Marquee "fokus": logo bergeser satu langkah setiap beberapa detik. Logo di tengah
  tampil berwarna penuh di dalam tanda kurung, sisanya abu-abu redup.
  Daftar diulang tiga kali agar perputaran tidak pernah terlihat kosong; setelah
  satu putaran, posisi dilompatkan kembali tanpa transisi (tak terlihat karena isinya sama).
*/

const BRANDS: { name: string; icon: SimpleIcon }[] = [
  { name: "MySQL", icon: siMysql },
  { name: "PostgreSQL", icon: siPostgresql },
  { name: "MariaDB", icon: siMariadb },
  { name: "SQLite", icon: siSqlite },
  { name: "Synology NAS", icon: siSynology },
  { name: "Cloudflare R2", icon: siCloudflare },
  { name: "Backblaze B2", icon: siBackblaze },
  { name: "Wasabi", icon: siWasabi },
  { name: "MinIO", icon: siMinio },
  { name: "DigitalOcean", icon: siDigitalocean },
  { name: "Google Drive", icon: siGoogledrive },
]

const W = 210 // lebar satu sel (px)
const STEP_MS = 2200
const N = BRANDS.length

// Warna merek yang terlalu gelap tidak terbaca di tema gelap: pakai warna teks biasa.
function darkSafe(hex: string) {
  const n = parseInt(hex, 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.12 ? "var(--foreground)" : `#${hex}`
}

// Makin jauh dari fokus: makin blur, pudar, dan kecil (seperti kedalaman lensa).
const DEPTH = [
  { blur: 0, opacity: 1, scale: 1.04 },
  { blur: 1.5, opacity: 0.55, scale: 0.97 },
  { blur: 3.5, opacity: 0.32, scale: 0.94 },
  { blur: 6, opacity: 0.18, scale: 0.92 },
]

function Brand({ name, icon, distance }: { name: string; icon: SimpleIcon; distance: number }) {
  const focused = distance === 0
  const depth = DEPTH[Math.min(distance, DEPTH.length - 1)]
  return (
    <div
      style={{
        width: W,
        ["--c" as string]: `#${icon.hex}`,
        ["--cd" as string]: darkSafe(icon.hex),
        filter: `blur(${depth.blur}px)${focused ? "" : " grayscale(1)"}`,
        opacity: depth.opacity,
        transform: `scale(${depth.scale})`,
      }}
      className={cn(
        "flex shrink-0 items-center justify-center gap-2.5 transition-[opacity,filter,color,transform] duration-700 ease-[cubic-bezier(0.65,0,0.35,1)]",
        focused ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 shrink-0 transition-colors duration-700", focused && "fill-(--c) dark:fill-(--cd)")} fill="currentColor">
        <path d={icon.path} />
      </svg>
      <span className="text-[17px] font-medium tracking-[-0.02em] whitespace-nowrap">{name}</span>
    </div>
  )
}

export function LogoMarquee() {
  const [idx, setIdx] = React.useState(N)
  const [animate, setAnimate] = React.useState(true)
  const [paused, setPaused] = React.useState(false)
  // hemat CPU: berhenti saat di luar layar atau tab tidak terlihat
  const rootRef = React.useRef<HTMLDivElement>(null)
  const [visible, setVisible] = React.useState(false)
  React.useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let inView = false
    const sync = () => setVisible(inView && document.visibilityState === "visible")
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting
      sync()
    })
    io.observe(el)
    document.addEventListener("visibilitychange", sync)
    return () => {
      io.disconnect()
      document.removeEventListener("visibilitychange", sync)
    }
  }, [])

  React.useEffect(() => {
    if (paused || !visible || matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const t = setInterval(() => {
      setAnimate(true)
      setIdx((i) => i + 1)
    }, STEP_MS)
    return () => clearInterval(t)
  }, [paused, visible])

  // Selesai satu putaran: lompat kembali ke salinan tengah tanpa transisi.
  const onEnd = (e: React.TransitionEvent) => {
    // abaikan transisi milik logo di dalamnya (event-nya ikut naik ke sini)
    if (e.target !== e.currentTarget) return
    if (idx >= 2 * N) {
      setAnimate(false)
      setIdx(idx - N)
    }
  }

  const items = [...BRANDS, ...BRANDS, ...BRANDS]
  const focusName = BRANDS[idx % N].name

  return (
    <div
      ref={rootRef}
      className="relative h-32 overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label={`Works with ${BRANDS.map((b) => b.name).join(", ")}`}
      role="img"
    >
      {/* pudar di kedua tepi */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-linear-to-r from-background to-transparent md:w-48" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-linear-to-l from-background to-transparent md:w-48" />

      <div
        className={cn("absolute top-0 left-1/2 flex h-full items-center", animate && "transition-transform duration-700 ease-[cubic-bezier(0.65,0,0.35,1)]")}
        style={{ transform: `translateX(${-(idx * W + W / 2)}px)` }}
        onTransitionEnd={onEnd}
      >
        {items.map((b, i) => (
          <Brand key={i} name={b.name} icon={b.icon} distance={Math.abs(i - idx)} />
        ))}
      </div>

      {/* tanda kurung fokus, diam di tengah */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <span className="flex items-center justify-between font-light text-foreground" style={{ width: W + 36 }}>
          <span className="-mt-2 text-[64px] leading-none">(</span>
          <span className="-mt-2 text-[64px] leading-none">)</span>
        </span>
      </div>
      <span className="sr-only" aria-live="off">
        {focusName}
      </span>
    </div>
  )
}
