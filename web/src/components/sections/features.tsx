"use client"

import * as React from "react"
import { useInView } from "motion/react"
import {
  BellRing,
  CalendarClock,
  Copy,
  Filter,
  KeyRound,
  Layers,
  LockKeyhole,
  Repeat,
  RotateCcw,
  ServerCog,
  ShieldCheck,
} from "lucide-react"
import { Panel, PanelHead, SectionHead } from "@/components/kit/panel"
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
  { Icon: RotateCcw, t: "One-click restore", d: "Fresh database, or over the original with a safety copy." },
  { Icon: CalendarClock, t: "Any schedule", d: "Intervals, several times a day, weekly, monthly." },
  { Icon: Layers, t: "Retention", d: "Old backups clean up after themselves." },
  { Icon: Copy, t: "Mirror mode", d: "A 1:1 copy that only moves what changed." },
  { Icon: Filter, t: "Exclusions", d: "Skip node_modules, *.log, any pattern." },
  { Icon: Repeat, t: "Auto retry", d: "Up to five retries, spaced however you want." },
  { Icon: BellRing, t: "Alerts", d: "Missed runs, stale backups, full disks." },
  { Icon: ServerCog, t: "Windows Service", d: "Runs as SYSTEM from boot. No login required." },
]

export function Features() {
  return (
    <section id="features" className="flex flex-col gap-(--gap) pt-28 md:pt-44">
      <SectionHead index="02" label="Features" title="A backup that won't open is just a file." />

      <div className="grid gap-(--gap) lg:grid-cols-2">
        <Highlight
          icon={<ShieldCheck />}
          label="Verification"
          title="Read back from the target. Never assumed."
          body="Every ZIP entry CRC-checked. Every SQL dump read to its last line."
          art={<VerifyArt />}
        />
        <Highlight
          icon={<LockKeyhole />}
          label="Encryption"
          delay={0.06}
          title="AES-256. Zero lock-in."
          body="Standard WinZip AES. Opens in 7-Zip with your password."
          art={<EncryptArt />}
        />
      </div>

      <Reveal>
        <Panel className="grid gap-x-12 gap-y-10 p-6 sm:grid-cols-2 md:p-12 lg:grid-cols-4">
          {ALL.map(({ Icon, t, d }) => (
            <div key={t} className="flex flex-col gap-3">
              <Icon className="size-[18px] text-primary" />
              <div>
                <h3 className="mb-1.5 text-[15px] leading-snug font-semibold">{t}</h3>
                <p className="text-[14px] leading-[1.55] text-muted-foreground">{d}</p>
              </div>
            </div>
          ))}
        </Panel>
      </Reveal>
    </section>
  )
}
