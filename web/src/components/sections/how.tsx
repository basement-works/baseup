"use client"

import * as React from "react"
import { AnimatePresence, motion } from "motion/react"
import { CalendarClock, Check, Cloud, Database, HardDrive, Network, Server, ShieldCheck } from "lucide-react"
import { Brackets, Panel, PanelHead, SectionHead } from "@/components/kit/panel"
import { cn } from "@/lib/utils"

const STEPS = [
  {
    tag: "Source",
    title: "Add a database or a folder",
    body: "Host, user, password. Pick one database, a few, or all of them. A database created next month gets picked up without touching the job.",
  },
  {
    tag: "Target",
    title: "Choose where it goes",
    body: "A folder on this machine, a share on the office NAS, a server over SFTP, or an S3 bucket. You browse and create target folders inside the app instead of typing paths.",
  },
  {
    tag: "Schedule",
    title: "Decide when",
    body: "Every 30 minutes, at 12:00 and 18:00 each day, or on the 1st of every month. Before you save, Baseup lists the next five run times, so nothing is left to guesswork.",
  },
  {
    tag: "Done",
    title: "Close the app",
    body: "In Windows Service mode, backups run from the moment the machine boots, with nobody logged in. Failed runs retry. Anything that still fails becomes a notification.",
  },
] as const

/* ---------------- Mini views ---------------- */

function Typed({ text, delay = 0 }: { text: string; delay?: number }) {
  const [n, setN] = React.useState(0)
  React.useEffect(() => {
    setN(0)
    let i = 0
    let t: number
    const start = window.setTimeout(function step() {
      i++
      setN(i)
      if (i < text.length) t = window.setTimeout(step, 36)
    }, delay)
    return () => {
      clearTimeout(start)
      clearTimeout(t)
    }
  }, [text, delay])
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="inline-block h-3.5 w-[7px] translate-y-0.5 bg-primary" />}
    </>
  )
}

function Field({ k, v, delay }: { k: string; v: string; delay: number }) {
  return (
    <div className="flex items-center gap-(--gap)">
      <span className="label flex h-10 w-28 shrink-0 items-center bg-panel-2 px-3 text-dim">{k}</span>
      <span className="hairline flex h-10 flex-1 items-center bg-background px-3 font-mono text-[13px]">
        <Typed text={v} delay={delay} />
      </span>
    </div>
  )
}

function StepSource() {
  return (
    <div className="flex flex-col gap-(--gap)">
      <Field k="Engine" v="MySQL / MariaDB" delay={0} />
      <Field k="Host" v="192.168.1.20:3306" delay={500} />
      <Field k="User" v="backup_ro" delay={1100} />
      <Field k="Databases" v="All databases (12)" delay={1500} />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2.3 }}
        className="mt-2 flex h-10 items-center justify-between bg-primary/12 px-3 font-mono text-[12px] font-medium text-primary"
      >
        <span>TEST CONNECTION</span>
        <span className="flex items-center gap-2">
          <Check className="size-3.5" strokeWidth={2.5} /> OK · 41 ms
        </span>
      </motion.div>
    </div>
  )
}

const DEST_ROWS = [
  { Icon: HardDrive, k: "This computer", v: "D:\\Backup" },
  { Icon: Network, k: "Network share", v: "\\\\office-nas\\backup" },
  { Icon: Server, k: "SFTP", v: "deploy@vps:/srv/backup" },
  { Icon: Cloud, k: "S3", v: "r2://db-archive/daily" },
]

function StepDest() {
  const [sel, setSel] = React.useState(1)
  React.useEffect(() => {
    const t = setInterval(() => setSel((s) => (s + 1) % DEST_ROWS.length), 1600)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="flex flex-col gap-(--gap)">
      {DEST_ROWS.map((r, i) => (
        <div
          key={r.k}
          className={cn("relative flex h-12 items-center gap-3 px-3 transition-colors duration-200", i === sel ? "hairline bg-background" : "bg-panel-2")}
        >
          {i === sel && <motion.span layoutId="dest-sel" className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
          <r.Icon className={cn("size-4", i === sel ? "text-primary" : "text-dim")} />
          <span className="text-sm font-medium">{r.k}</span>
          <span className="ml-auto truncate font-mono text-[12px] text-muted-foreground">{r.v}</span>
        </div>
      ))}
      <div className="hairline mt-2 bg-background p-3">
        <div className="label mb-2 flex justify-between text-dim">
          <span>Free space</span>
          <span className="text-foreground">1.2 TB of 4 TB</span>
        </div>
        <div className="flex gap-[2px]">
          {Array.from({ length: 32 }, (_, i) => (
            <span key={i} className={cn("h-2 flex-1", i < 22 ? "bg-foreground/75" : "bg-panel-2")} />
          ))}
        </div>
      </div>
    </div>
  )
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function StepSchedule() {
  const [runs, setRuns] = React.useState<Date[]>([])
  React.useEffect(() => {
    const out: Date[] = []
    const now = new Date()
    for (let day = 0; out.length < 5 && day < 7; day++) {
      for (const h of [12, 18]) {
        const t = new Date(now)
        t.setDate(now.getDate() + day)
        t.setHours(h, 0, 0, 0)
        if (t > now && out.length < 5) out.push(t)
      }
    }
    setRuns(out)
  }, [])
  return (
    <div className="flex flex-col gap-(--gap)">
      <div className="grid grid-cols-3 gap-(--gap)">
        {["Interval", "Daily", "Monthly"].map((m) => (
          <span
            key={m}
            className={cn("label flex h-10 items-center justify-center", m === "Daily" ? "bg-primary text-primary-foreground" : "bg-panel-2 text-dim")}
          >
            {m}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-(--gap)">
        <span className="label flex h-10 w-28 items-center bg-panel-2 px-3 text-dim">At</span>
        {["12:00", "18:00"].map((h) => (
          <span key={h} className="hairline flex h-10 items-center bg-background px-3 font-mono text-[13px]">
            {h}
          </span>
        ))}
      </div>
      <div className="hairline mt-2 bg-background p-3">
        <div className="label mb-2 text-dim">Next 5 runs</div>
        <ul className="flex flex-col">
          {runs.map((r, i) => (
            <motion.li
              key={r.toISOString()}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.12 + i * 0.08 }}
              className="flex justify-between border-b border-dashed border-line py-1.5 font-mono text-[12.5px] last:border-0"
            >
              <span className="text-muted-foreground">
                {DAYS[r.getDay()]}, {MONTHS[r.getMonth()]} {r.getDate()}
              </span>
              <span className={i === 0 ? "font-medium text-primary" : ""}>{String(r.getHours()).padStart(2, "0")}:00</span>
            </motion.li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function StepService() {
  const [s, setS] = React.useState(0)
  React.useEffect(() => {
    const t = setInterval(() => setS((v) => v + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const up = 19 * 3600 + 42 * 60 + s
  const hh = Math.floor(up / 3600)
  const mm = Math.floor((up % 3600) / 60)
  const ss = up % 60
  return (
    <div className="flex flex-col gap-(--gap)">
      <div className="hairline flex h-12 items-center gap-3 bg-background px-3">
        <span className="size-2 bg-primary" style={{ animation: "blink 1.2s steps(1) infinite" }} />
        <span className="text-sm font-medium">Windows Service running</span>
        <span className="ml-auto font-mono text-[12px] text-muted-foreground">SYSTEM</span>
      </div>
      {[
        ["Up since boot", `${hh}h ${String(mm).padStart(2, "0")}m ${String(ss).padStart(2, "0")}s`],
        ["User logged in", "not required"],
        ["Last run", "02:00 · 38 s"],
        ["Result", "verified"],
      ].map(([k, v]) => (
        <div key={k} className="flex h-10 items-center justify-between bg-panel-2 px-3">
          <span className="label text-dim">{k}</span>
          <span className={cn("font-mono text-[12.5px] tabular-nums", v === "verified" && "flex items-center gap-1.5 font-medium text-primary")}>
            {v === "verified" && <ShieldCheck className="size-3.5" />}
            {v}
          </span>
        </div>
      ))}
    </div>
  )
}

const VIEWS = [StepSource, StepDest, StepSchedule, StepService]
const VIEW_ICONS = [Database, HardDrive, CalendarClock, ShieldCheck]

/* ---------------- Section ---------------- */

export function How() {
  const [active, setActive] = React.useState(0)
  const refs = React.useRef<(HTMLDivElement | null)[]>([])

  React.useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i))
      },
      { rootMargin: "-48% 0px -48% 0px" },
    )
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  const View = VIEWS[active]
  const Icon = VIEW_ICONS[active]

  return (
    <section id="how-it-works" className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <SectionHead index="01" label="How it works" title="Four steps. After that, you stop opening it.">
        Setup takes about five minutes. Nothing to install on your database servers, no account to create, and none of
        your files ever pass through our servers.
      </SectionHead>

      <div className="grid gap-(--gap) lg:grid-cols-2">
        <div className="flex flex-col gap-(--gap)">
          {STEPS.map((s, i) => (
            <div
              key={s.tag}
              ref={(el) => {
                refs.current[i] = el
              }}
              data-i={i}
            >
              <Panel className="flex min-h-[34vh] flex-col justify-between gap-8 p-5 md:p-10">
                <div className="flex items-center justify-between">
                  <span className={cn("label transition-colors", active === i ? "text-primary" : "text-dim")}>
                    {String(i + 1).padStart(2, "0")} / {s.tag}
                  </span>
                  <span className={cn("h-[3px] bg-primary transition-all duration-700 ease-out-expo", active === i ? "w-16" : "w-0")} />
                </div>
                <div>
                  <h3
                    className={cn(
                      "mb-3 text-[26px] leading-tight font-semibold tracking-[-0.025em] transition-colors duration-300 md:text-[34px]",
                      active !== i && "text-dim",
                    )}
                  >
                    {s.title}
                  </h3>
                  <p className="max-w-md text-pretty text-[16px] leading-[1.6] text-muted-foreground">{s.body}</p>
                </div>
                <div className="lg:hidden">{React.createElement(VIEWS[i])}</div>
              </Panel>
            </div>
          ))}
        </div>

        <div className="hidden lg:block">
          <div className="sticky top-[calc(3.5rem+var(--gap)*2)] flex flex-col gap-(--gap)">
            <PanelHead icon={<Icon />} label={`Baseup / ${STEPS[active].tag}`} count={`${active + 1}/4`} />
            <Panel className="relative min-h-[440px] p-10">
              <Brackets />
              <AnimatePresence mode="wait">
                <motion.div
                  key={active}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="mx-auto max-w-md"
                >
                  <View />
                </motion.div>
              </AnimatePresence>
            </Panel>
            <div className="grid grid-cols-4 gap-(--gap)">
              {STEPS.map((s, i) => (
                <div key={s.tag} className="relative h-1.5 overflow-hidden bg-panel">
                  <motion.span
                    className="absolute inset-y-0 left-0 bg-primary"
                    animate={{ width: i <= active ? "100%" : "0%" }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
