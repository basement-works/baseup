"use client"

import * as React from "react"
import { Play, RotateCcw, SlidersHorizontal, SquareTerminal } from "lucide-react"
import { Brackets, Count, Panel, PanelHead, SectionHead } from "@/components/kit/panel"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

type Src = "mysql" | "pg" | "sqlite" | "folder"
type Dst = "local" | "smb" | "sftp" | "s3"

const SRC: { key: Src; label: string }[] = [
  { key: "mysql", label: "MySQL" },
  { key: "pg", label: "PostgreSQL" },
  { key: "sqlite", label: "SQLite" },
  { key: "folder", label: "Folder" },
]
const DST: { key: Dst; label: string; path: string; secs: number }[] = [
  { key: "local", label: "Local", path: "D:\\Backup\\", secs: 0.4 },
  { key: "smb", label: "SMB", path: "\\\\office-nas\\backup\\", secs: 1.8 },
  { key: "sftp", label: "SFTP", path: "deploy@vps:/srv/backup/", secs: 3.1 },
  { key: "s3", label: "S3", path: "r2://db-archive/daily/", secs: 2.6 },
]

type Line = { t: number; tag: string; msg: string; tone?: "ok" | "warn" | "dim" }

const n = (v: number, d = 1) => v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })

function script(src: Src, dst: Dst[], aes: boolean, verify: boolean): Line[] {
  const L: Line[] = []
  let t = 0
  const add = (dt: number, tag: string, msg: string, tone?: Line["tone"]) => {
    t += dt
    L.push({ t, tag, msg, tone })
  }
  const name = src === "folder" ? "htdocs-app" : src === "sqlite" ? "inventory" : "sales_db"
  add(0, "start", `job "${name}" · daily at 02:00`, "dim")
  let size = 0
  if (src === "mysql") {
    add(0.12, "mysql", "connected to 192.168.1.20:3306 (MariaDB 11.4)")
    add(0.3, "dump", "42 tables, 6 views, 3 triggers, 2 procedures, 1 event")
    add(4.2, "dump", `done, ${n(186.4)} MB → ${name}.sql`, "ok")
    size = 186.4
  } else if (src === "pg") {
    add(0.15, "pg", "connected to db.internal:5432 (PostgreSQL 17)")
    add(0.3, "dump", "pg_dump, plain format, 3 schemas")
    add(3.6, "dump", `done, ${n(142.9)} MB → ${name}.sql`, "ok")
    size = 142.9
  } else if (src === "sqlite") {
    add(0.05, "sqlite", "3 .db files in C:\\apps\\pos\\data, WAL mode")
    add(0.6, "copy", "consistent copy, safe with WAL", "ok")
    size = 64.2
  } else {
    add(0.08, "scan", "C:\\xampp\\htdocs\\app, excluding node_modules, *.log")
    add(1.4, "scan", `1,284 files, ${n(312.5)} MB`)
    add(0.1, "skip", "storage/logs/app.log is open in another process", "warn")
    size = 312.5
  }
  const zipped = src === "folder" ? size * 0.62 : size * 0.17
  add(0.4, "zip", `ZIP64 ${n(size)} MB → ${n(zipped)} MB`)
  if (aes) add(0.9, "aes", "encrypted, AES-256 (WinZip AE-2)")
  for (const k of dst) {
    const d = DST.find((x) => x.key === k)!
    add(d.secs, "ship", `${d.label.toLowerCase().padEnd(5, " ")} ${d.path}  ${n(zipped)} MB${k === "s3" ? "  multipart" : ""}`, "ok")
  }
  if (verify) {
    const entries = src === "folder" ? "1,282/1,282" : src === "sqlite" ? "3/3" : "1/1"
    for (const k of dst) {
      const d = DST.find((x) => x.key === k)!
      add(
        0.35,
        "verify",
        `${d.label.toLowerCase().padEnd(5, " ")} read back, CRC ${entries} match${src === "mysql" || src === "pg" ? ", SQL end marker found" : ""}`,
        "ok",
      )
    }
  }
  add(0.05, "retain", `keep 7, removed ${name}_2026-11-08.zip`, "dim")
  add(0.02, "done", `${n(t + 0.02)} s · ${dst.length} target${dst.length === 1 ? "" : "s"} · ${verify ? "verified" : "NOT verified"}`, verify ? "ok" : "warn")
  return L
}

function Chip({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "label flex h-10 flex-1 items-center justify-center gap-2 px-3 transition-colors duration-150",
        on ? "bg-foreground text-background" : "hairline bg-panel-2 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  )
}

export function Simulator() {
  const [src, setSrc] = React.useState<Src>("mysql")
  const [dst, setDst] = React.useState<Dst[]>(["local", "s3"])
  const [aes, setAes] = React.useState(true)
  const [verify, setVerify] = React.useState(true)
  const [lines, setLines] = React.useState<Line[]>([])
  const [running, setRunning] = React.useState(false)
  const timers = React.useRef<number[]>([])
  const box = React.useRef<HTMLDivElement>(null)

  const stop = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  React.useEffect(() => stop, [])

  const run = () => {
    stop()
    const all = script(src, dst, aes, verify)
    setLines([])
    setRunning(true)
    // replay sped up: 1 simulated second = 140 ms
    all.forEach((l, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setLines((p) => [...p, l])
          if (i === all.length - 1) setRunning(false)
        }, 120 + l.t * 140 + i * 60),
      )
    })
  }

  React.useEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])

  const toggleDst = (k: Dst) =>
    setDst((p) =>
      p.includes(k) ? (p.length > 1 ? p.filter((x) => x !== k) : p) : DST.map((d) => d.key).filter((x) => x === k || p.includes(x)),
    )

  return (
    <section id="try" className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <SectionHead index="03" label="Try it" title="Set up one job. Watch what Baseup does with it.">
        This runs in your browser, but the steps and the log lines follow the real app. Switch off verification and see
        which lines go missing.
      </SectionHead>

      <div className="grid gap-(--gap) lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-(--gap)">
          <PanelHead icon={<SlidersHorizontal />} label="New job" />
          <Panel className="flex flex-1 flex-col gap-7 p-5 md:p-7">
            <fieldset>
              <legend className="label mb-2.5 text-dim">Source</legend>
              <div className="grid grid-cols-2 gap-(--gap) sm:grid-cols-4">
                {SRC.map((s) => (
                  <Chip key={s.key} on={src === s.key} onClick={() => setSrc(s.key)}>
                    {s.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label mb-2.5 text-dim">Targets, pick one or more</legend>
              <div className="grid grid-cols-2 gap-(--gap) sm:grid-cols-4">
                {DST.map((d) => (
                  <Chip key={d.key} on={dst.includes(d.key)} onClick={() => toggleDst(d.key)}>
                    {d.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-col gap-(--gap)">
              {[
                ["AES-256 encryption", "Password-protected ZIP that 7-Zip can open", aes, setAes] as const,
                ["Verify after upload", "Read it back from the target and check CRCs", verify, setVerify] as const,
              ].map(([k, d, v, set]) => (
                <label key={k} className="hairline flex cursor-pointer items-center gap-4 bg-panel-2 px-4 py-3.5">
                  <span className="flex-1">
                    <span className="block text-[15px] font-medium">{k}</span>
                    <span className="block text-[13px] text-muted-foreground">{d}</span>
                  </span>
                  <Switch checked={v} onCheckedChange={set} className="data-[state=checked]:bg-primary" />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={run}
              className="group mt-auto flex h-12 items-stretch gap-[3px] font-mono text-[13px] font-medium tracking-[0.06em] text-primary-foreground"
            >
              <span className="flex flex-1 items-center bg-primary px-4 transition-colors group-hover:bg-[#ff5c22]">
                {running ? "RUNNING…" : lines.length ? "RUN AGAIN" : "RUN BACKUP"}
              </span>
              <span className="grid w-12 place-items-center bg-primary transition-colors group-hover:bg-[#ff5c22]">
                {lines.length && !running ? <RotateCcw className="size-4" /> : <Play className="size-4" />}
              </span>
            </button>
          </Panel>
        </div>

        <div className="flex flex-col gap-(--gap)">
          <PanelHead icon={<SquareTerminal />} label="engine.log" count={`${lines.length} lines`} />
          <Panel className="relative flex min-h-[420px] flex-1 flex-col bg-background p-1">
            <Brackets />
            <div ref={box} data-lenis-prevent className="h-[452px] overflow-y-auto p-4 font-mono text-[12.5px] leading-[1.9] md:p-6">
              {lines.length === 0 && (
                <p className="text-dim">
                  Nothing has run yet. Set up the job on the left, then press <span className="text-primary">Run backup</span>.
                </p>
              )}
              {lines.map((l, i) => (
                <div key={i} className="flex gap-3 whitespace-pre-wrap">
                  <span className="w-11 shrink-0 text-right tabular-nums text-dim">{n(l.t, 2)}</span>
                  <span className={cn("w-14 shrink-0 font-medium", l.tone === "warn" || l.tag === "done" ? "text-primary" : "text-foreground")}>
                    {l.tag}
                  </span>
                  <span
                    className={cn(
                      "min-w-0 break-words",
                      l.tone === "dim" ? "text-dim" : l.tone === "warn" ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {l.msg}
                  </span>
                </div>
              ))}
              {running && (
                <span className="ml-[7.25rem] inline-block h-4 w-2 translate-y-0.5 bg-primary" style={{ animation: "blink 1s steps(1) infinite" }} />
              )}
            </div>
          </Panel>
          <Panel className="flex h-11 items-center gap-3 px-4">
            <span className="label text-dim">Status</span>
            <span className="label text-foreground">{running ? "Running" : lines.length ? "Finished" : "Idle"}</span>
            <Count className="ml-auto">
              {SRC.find((s) => s.key === src)?.label} → {dst.length} target{dst.length === 1 ? "" : "s"}
            </Count>
          </Panel>
        </div>
      </div>
    </section>
  )
}
