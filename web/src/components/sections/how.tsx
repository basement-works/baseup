"use client"

import * as React from "react"
import { CalendarClock, Database, HardDrive, Moon } from "lucide-react"
import type { Dict } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type Line = { t: string; c?: "ok" | "dim" | "brand" }

const STEPS: { id: string; Icon: typeof Database; lines: Line[] }[] = [
  {
    id: "source",
    Icon: Database,
    lines: [
      { t: "engine     MySQL / MariaDB", c: "dim" },
      { t: "host       192.168.1.20:3306" },
      { t: "user       backup_ro" },
      { t: "databases  all (12), new ones included" },
      { t: "" },
      { t: "✓ connected · MySQL 8.0.36", c: "ok" },
    ],
  },
  {
    id: "target",
    Icon: HardDrive,
    lines: [
      { t: "D:\\Backup                 812 GB free" },
      { t: "\\\\office-nas\\backup       2.1 TB free" },
      { t: "sftp://vps-01/backups     118 GB free" },
      { t: "s3://backups-eu           (bucket)" },
      { t: "" },
      { t: "✓ 4 targets reachable", c: "ok" },
    ],
  },
  {
    id: "schedule",
    Icon: CalendarClock,
    lines: [
      { t: "next runs", c: "dim" },
      { t: "Mon 15 Dec  02:00" },
      { t: "Tue 16 Dec  02:00" },
      { t: "Wed 17 Dec  02:00" },
      { t: "Thu 18 Dec  02:00" },
      { t: "Fri 19 Dec  02:00" },
    ],
  },
  {
    id: "done",
    Icon: Moon,
    lines: [
      { t: "02:00:00  run started · Sales DB", c: "dim" },
      { t: "02:00:31  dump sales_db       1.84 GB" },
      { t: "02:00:34  encrypt             AES-256" },
      { t: "02:00:37  upload  \\\\office-nas\\backup" },
      { t: "02:00:38  verify              CRC ok" },
      { t: "✓ success in 38 s", c: "ok" },
    ],
  },
]

function Terminal({ title, lines }: { title: string; lines: Line[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-white/10 bg-[#0b0b0d] shadow-[0_20px_60px_-20px_rgba(0,0,0,0.6)]">
      <div className="flex h-9 items-center gap-1.5 border-b border-white/10 px-3.5">
        <span className="size-2 rounded-full bg-white/15" />
        <span className="size-2 rounded-full bg-white/15" />
        <span className="size-2 rounded-full bg-white/15" />
        <span className="ml-2 font-mono text-[11.5px] text-white/45">{title}</span>
      </div>
      <pre className="overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-[1.75]">
        {lines.map((l, i) => (
          <div
            key={i}
            className={cn(
              "min-h-[1.75em] whitespace-pre",
              l.c === "ok" ? "text-[#3ccf7a]" : l.c === "dim" ? "text-white/40" : "text-white/80",
            )}
          >
            {l.t}
          </div>
        ))}
      </pre>
    </div>
  )
}

export function How({ t }: { t: Dict["how"] }) {
  const steps = STEPS.map((s, i) => ({ ...s, ...t.steps[i] }))
  const [active, setActive] = React.useState(STEPS[0].id)
  const refs = React.useRef<(HTMLElement | null)[]>([])

  React.useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive((e.target as HTMLElement).dataset.step!)
      },
      { rootMargin: "-45% 0px -50% 0px" },
    )
    refs.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [])

  return (
    <section id="how-it-works" data-header-theme="dark" className="dark border-t bg-[#111114] text-[#ededed]">
      <div className="border-b border-white/10 px-6 py-4 font-mono text-[12px] tracking-[0.08em] text-white/60 uppercase md:px-14">
        {t.eyebrow}
      </div>
      <div className="px-6 pt-16 pb-6 md:px-14 md:pt-20">
        <h2 className="max-w-2xl text-balance text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.04em] text-white">
          {t.title}
        </h2>
        <p className="mt-5 max-w-lg text-pretty text-[17px] leading-[1.6] text-white/65">
          {t.sub}
        </p>
      </div>

      <div className="grid border-t border-white/10 md:grid-cols-[220px_1fr]">
        {/* navigasi langkah, menempel saat menggulir */}
        <nav aria-label="Steps" className="hidden border-r border-white/10 md:block">
          <ul className="sticky top-16 flex flex-col gap-1 px-8 py-10">
            {steps.map((s) => (
              <li key={s.id}>
                <a
                  href={`#step-${s.id}`}
                  className={cn(
                    "flex items-center gap-3 py-2 text-[15px] transition-colors duration-200",
                    active === s.id ? "text-white" : "text-white/35 hover:text-white/70",
                  )}
                >
                  <s.Icon className={cn("size-4", active === s.id && "text-[#ff6a2b]")} />
                  {s.tag}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          {steps.map((s, i) => (
            <article
              key={s.id}
              id={`step-${s.id}`}
              data-step={s.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              className="grid scroll-mt-20 items-center gap-10 border-white/10 not-first:border-t px-6 py-14 md:px-12 md:py-20 lg:grid-cols-[1fr_1.15fr] lg:gap-14"
            >
              <div>
                <p className="font-mono text-[12px] tracking-[0.08em] text-white/50 uppercase">
                  0{i + 1} · {s.tag}
                </p>
                <h3 className="mt-4 text-[clamp(1.6rem,2.6vw,2.1rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-white">
                  {s.title}
                </h3>
                <p className="mt-4 max-w-sm text-pretty text-[16px] leading-[1.6] text-white/65">{s.body}</p>
              </div>
              <Terminal title={s.panel} lines={s.lines} />
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
