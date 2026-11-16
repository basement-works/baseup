"use client"

import * as React from "react"
import { useInView } from "motion/react"
import {
  BellRing,
  CalendarClock,
  Copy,
  Database,
  FileLock2,
  Filter,
  HardDriveUpload,
  History,
  KeyRound,
  Layers,
  ListChecks,
  LockKeyhole,
  Repeat,
  RotateCcw,
  ServerCog,
  ShieldCheck,
  SkipForward,
  Activity,
  Download,
} from "lucide-react"
import { Count, Panel, PanelHead, SectionHead } from "@/components/kit/panel"
import { Reveal } from "@/components/kit/reveal"
import { cn } from "@/lib/utils"

/* ---------------- Sorotan 1: verifikasi ---------------- */

const FILES = [
  ["sales_db.sql", "a3f9c21e"],
  ["htdocs/app/index.php", "0b7d44a1"],
  ["uploads/2026/11/inv-0412.pdf", "5c88d0b7"],
  ["inventory.db", "e41a7c90"],
]

function VerifyArt() {
  const ref = React.useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.4 })
  const [n, setN] = React.useState(0)
  React.useEffect(() => {
    if (!inView) return
    const t = setInterval(() => setN((v) => (v >= FILES.length + 3 ? 0 : v + 1)), 600)
    return () => clearInterval(t)
  }, [inView])
  const done = n >= FILES.length
  return (
    <div ref={ref} className="flex flex-col gap-[3px] font-mono text-[13px]">
      {FILES.map(([f, crc], i) => {
        const ok = i < n
        return (
          <div key={f} className="flex h-9 items-center gap-3 bg-background px-3">
            <span className={cn("w-12 shrink-0 font-semibold", ok ? "text-primary" : "text-dim")}>{ok ? "OK" : "··"}</span>
            <span className="truncate text-muted-foreground">{f}</span>
            <span className={cn("ml-auto hidden tabular-nums sm:inline", ok ? "text-foreground" : "text-dim")}>
              {ok ? crc : "········"}
            </span>
          </div>
        )
      })}
      <div className={cn("flex h-9 items-center justify-between px-3 font-semibold", done ? "bg-primary text-primary-foreground" : "bg-panel-2 text-muted-foreground")}>
        <span>{done ? "All entries match" : `Checking ${Math.min(n + 1, FILES.length)} of ${FILES.length}`}</span>
        <span>{done ? "INTACT" : ""}</span>
      </div>
    </div>
  )
}

/* ---------------- Sorotan 2: enkripsi ---------------- */

const PLAIN = "INSERT INTO customers VALUES (2201,'Rina','+62 812…');"
const HEX = "0123456789abcdef"

function EncryptArt() {
  const [locked, setLocked] = React.useState(true)
  const cipher = React.useMemo(
    () => PLAIN.split("").map((c, i) => (c === " " ? " " : HEX[(i * 7 + c.charCodeAt(0)) % 16])).join(""),
    [],
  )
  const [out, setOut] = React.useState(cipher)
  React.useEffect(() => {
    const target = locked ? cipher : PLAIN
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 600)
      const k = Math.floor(p * target.length)
      setOut(target.split("").map((c, i) => (i < k ? c : c === " " ? " " : HEX[(Math.random() * 16) | 0])).join(""))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [locked, cipher])
  return (
    <button
      type="button"
      onMouseEnter={() => setLocked(false)}
      onMouseLeave={() => setLocked(true)}
      onClick={() => setLocked((v) => !v)}
      className="flex w-full flex-col gap-[3px] text-left"
      aria-label="Hover or tap to decrypt"
    >
      <div className="label flex h-9 items-center justify-between bg-background px-3 text-dim">
        <span>backup-2026-11-15.zip</span>
        <span className={locked ? "text-primary" : "text-foreground"}>{locked ? "AES-256" : "Opened in 7-Zip"}</span>
      </div>
      <div className="min-h-[7.5rem] bg-background p-3 font-mono text-[13px] leading-relaxed break-all text-muted-foreground">
        {out}
      </div>
      <div className="label flex h-9 items-center gap-2 bg-background px-3 text-dim">
        {locked ? <LockKeyhole className="size-3.5" /> : <KeyRound className="size-3.5 text-primary" />}
        {locked ? "Hover to decrypt" : "Password accepted"}
      </div>
    </button>
  )
}

function Highlight({
  icon,
  label,
  title,
  body,
  art,
  delay = 0,
}: {
  icon: React.ReactNode
  label: string
  title: string
  body: string
  art: React.ReactNode
  delay?: number
}) {
  return (
    <Reveal delay={delay} className="flex flex-col gap-(--gap)">
      <PanelHead icon={icon} label={label} />
      <Panel className="flex flex-1 flex-col gap-8 p-5 md:p-8">
        {art}
        <div className="mt-auto">
          <h3 className="mb-2 text-[22px] leading-tight font-semibold tracking-[-0.02em]">{title}</h3>
          <p className="max-w-md text-pretty text-[15px] leading-[1.6] text-muted-foreground">{body}</p>
        </div>
      </Panel>
    </Reveal>
  )
}

/* ---------------- Semua fitur lain, satu baris masing-masing ---------------- */

const ALL: { Icon: React.ComponentType<{ className?: string }>; t: string; d: string }[] = [
  { Icon: RotateCcw, t: "One-click restore", d: "Into a new database, or over the original after a safety backup." },
  { Icon: Layers, t: "Retention", d: "Keep the last N backups or N days, on servers and in the cloud too." },
  { Icon: CalendarClock, t: "Any schedule", d: "Interval, several times a day, weekly, monthly, with a start date." },
  { Icon: Database, t: "All databases", d: "Pick one, a few, or all. New databases join automatically." },
  { Icon: Copy, t: "Mirror mode", d: "A 1:1 copy that only transfers what changed." },
  { Icon: Filter, t: "Exclusions", d: "Skip node_modules, *.log, storage/cache, or any pattern." },
  { Icon: SkipForward, t: "Locked files", d: "Files in use are skipped and logged. The run still succeeds." },
  { Icon: Repeat, t: "Auto retry", d: "Up to five retries, with a delay you choose." },
  { Icon: BellRing, t: "Alerts", d: "Missed runs, overdue backups, disks and quotas running out." },
  { Icon: Activity, t: "Health checks", d: "Connections and folders tested on a timer. You hear when they recover." },
  { Icon: ServerCog, t: "Windows Service", d: "Runs as SYSTEM from boot. Nobody has to log in." },
  { Icon: History, t: "Full history", d: "Location, size, duration, and skipped files for every run." },
  { Icon: FileLock2, t: "App lock", d: "Password on open and when Windows locks. Schedules keep going." },
  { Icon: HardDriveUpload, t: "Big files", d: "Streaming dumps, ZIP64, and multipart uploads that resume." },
  { Icon: Download, t: "Checked updates", d: "New installers are verified against SHA-512 before they run." },
  { Icon: ListChecks, t: "Guided setup", d: "A short tour and a checklist that ends at your first good backup." },
]

export function Features() {
  return (
    <section id="features" className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <SectionHead index="02" label="Features" title="Most of the work happens after the file lands.">
        A backup that won&apos;t open is the same as no backup. Baseup checks it, rotates it, and gets it back for you.
      </SectionHead>

      <div className="grid gap-(--gap) lg:grid-cols-2">
        <Highlight
          icon={<ShieldCheck />}
          label="Verification"
          title="Read back from the target, never assumed"
          body="Every ZIP entry is CRC-checked and every SQL dump has to reach its end marker. Re-verify old backups from History any time."
          art={<VerifyArt />}
        />
        <Highlight
          icon={<LockKeyhole />}
          label="Encryption"
          delay={0.06}
          title="AES-256 that opens without Baseup"
          body="Archives use the standard WinZip AES format. 7-Zip and WinRAR open them, so your data is never locked in our app."
          art={<EncryptArt />}
        />
      </div>

      <div className="flex h-10 items-stretch gap-(--gap)">
        <div className="hairline flex flex-1 items-center justify-between bg-panel-2 px-3">
          <span className="label text-foreground">Also included</span>
          <Count>{ALL.length}</Count>
        </div>
      </div>
      <Reveal className="grid grid-cols-1 gap-(--gap) sm:grid-cols-2 lg:grid-cols-4">
        {ALL.map(({ Icon, t, d }) => (
          <Panel key={t} className="group flex gap-3.5 p-5 transition-colors duration-150 hover:bg-panel-2">
            <Icon className="mt-0.5 size-[18px] shrink-0 text-dim transition-colors duration-150 group-hover:text-primary" />
            <div>
              <h3 className="mb-1 text-[15px] leading-snug font-semibold">{t}</h3>
              <p className="text-[14px] leading-[1.5] text-muted-foreground">{d}</p>
            </div>
          </Panel>
        ))}
      </Reveal>
    </section>
  )
}
