"use client"

import * as React from "react"
import { Cloud, Database, FolderOpen, HardDrive, Network, Server } from "lucide-react"
import { useInView } from "motion/react"
import { cn } from "@/lib/utils"

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

const SOURCES = [
  { key: "mysql", label: "MySQL", sub: "dump .sql", Icon: Database, files: 1 },
  { key: "pg", label: "PostgreSQL", sub: "pg_dump", Icon: Database, files: 1 },
  { key: "sqlite", label: "SQLite", sub: "WAL-safe copy", Icon: Database, files: 3 },
  { key: "folder", label: "Folder", sub: "C:\\xampp\\htdocs", Icon: FolderOpen, files: 1279 },
] as const

const DESTS = [
  { key: "local", label: "Local", sub: "D:\\Backup", Icon: HardDrive },
  { key: "smb", label: "SMB", sub: "\\\\nas\\backup", Icon: Network },
  { key: "sftp", label: "SFTP", sub: "vps:/srv/backup", Icon: Server },
  { key: "s3", label: "S3", sub: "s3://archive", Icon: Cloud },
] as const

type Phase = "dump" | "pack" | "ship" | "verify" | "done"
const ORDER: Phase[] = ["dump", "pack", "ship", "verify", "done"]
const PHASES: { phase: Phase; at: number }[] = [
  { phase: "dump", at: 0 },
  { phase: "pack", at: 1500 },
  { phase: "ship", at: 3500 },
  { phase: "verify", at: 4900 },
  { phase: "done", at: 5900 },
]
const CYCLE = 8600

export const PHASE_LABEL: Record<Phase, string> = {
  dump: "Reading sources",
  pack: "Packing and encrypting",
  ship: "Shipping to targets",
  verify: "Reading it back",
  done: "Done. Verified.",
}

/* ------------------------------------------------------------------ */
/* Geometri (semua koordinat bilangan bulat agar garis 1px tajam)       */
/* ------------------------------------------------------------------ */

type Box = { x: number; y: number; w: number; h: number }
type Geo = {
  W: number
  H: number
  vertical: boolean
  src: Box[]
  dst: Box[]
  engine: Box
  joints: [number, number][]
  srcPath: (i: number) => string
  dstPath: (j: number) => string
}

function geometry(vertical: boolean): Geo {
  if (!vertical) {
    const cys = [72, 156, 240, 324]
    const mid = 198
    return {
      W: 876,
      H: 396,
      vertical,
      src: cys.map((cy) => ({ x: 16, y: cy - 24, w: 160, h: 48 })),
      dst: cys.map((cy) => ({ x: 700, y: cy - 24, w: 160, h: 48 })),
      engine: { x: 310, y: 64, w: 260, h: 268 },
      joints: [
        [224, mid],
        [656, mid],
      ],
      srcPath: (i) => `M176 ${cys[i]} H224 V${mid} H310`,
      dstPath: (j) => `M570 ${mid} H656 V${cys[j]} H700`,
    }
  }
  const cxs = [44, 132, 220, 308]
  return {
    W: 352,
    H: 640,
    vertical,
    src: cxs.map((cx) => ({ x: cx - 40, y: 8, w: 80, h: 72 })),
    dst: cxs.map((cx) => ({ x: cx - 40, y: 552, w: 80, h: 72 })),
    engine: { x: 16, y: 150, w: 320, h: 330 },
    joints: [
      [176, 112],
      [176, 516],
    ],
    srcPath: (i) => `M${cxs[i]} 80 V112 H176 V150`,
    dstPath: (j) => `M176 480 V516 H${cxs[j]} V552`,
  }
}

/* ------------------------------------------------------------------ */
/* Paket data                                                          */
/* ------------------------------------------------------------------ */

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function Packet({ d, dur, delay = 0, size = 6 }: { d: string; dur: number; delay?: number; size?: number }) {
  const pathRef = React.useRef<SVGPathElement>(null)
  const dotRef = React.useRef<SVGGElement>(null)
  React.useEffect(() => {
    const p = pathRef.current
    const g = dotRef.current
    if (!p || !g) return
    const len = p.getTotalLength()
    const t0 = performance.now() + delay
    let raf = 0
    const tick = (now: number) => {
      const t = (now - t0) / dur
      if (t < 0) g.style.opacity = "0"
      else if (t > 1) {
        g.style.opacity = "0"
        return
      } else {
        const pt = p.getPointAtLength(ease(t) * len)
        // dibulatkan ke piksel agar kotak tidak buram saat bergerak
        g.setAttribute("transform", `translate(${Math.round(pt.x)} ${Math.round(pt.y)})`)
        g.style.opacity = "1"
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [d, dur, delay])
  return (
    <>
      <path ref={pathRef} d={d} fill="none" stroke="none" />
      <g ref={dotRef} style={{ opacity: 0 }}>
        <rect x={-size} y={-size} width={size * 2} height={size * 2} style={{ fill: "var(--primary)", opacity: 0.2 }} />
        <rect x={-size / 2} y={-size / 2} width={size} height={size} style={{ fill: "var(--primary)" }} />
      </g>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Node                                                                */
/* ------------------------------------------------------------------ */

const mono = "var(--font-geist-mono), ui-monospace, monospace"
const T: React.CSSProperties = { fontFamily: mono, textRendering: "geometricPrecision" }

function Node({
  box,
  label,
  sub,
  Icon,
  on,
  hot,
  vertical,
  check,
  onToggle,
  onHover,
  side,
}: {
  box: Box
  label: string
  sub: string
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  on: boolean
  hot: boolean
  vertical: boolean
  check?: "none" | "wait" | "ok"
  onToggle: () => void
  onHover: (v: boolean) => void
  side: "src" | "dst"
}) {
  const { x, y, w, h } = box
  const fg = on ? "var(--foreground)" : "var(--dim)"
  const iconColor = on ? "var(--primary)" : "var(--dim)"
  return (
    <g
      role="switch"
      aria-checked={on}
      aria-label={`${side === "src" ? "Source" : "Target"}: ${label}`}
      tabIndex={0}
      className="cursor-pointer outline-none"
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onToggle()
        }
      }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onFocus={() => onHover(true)}
      onBlur={() => onHover(false)}
    >
      <rect x={x} y={y} width={w} height={h} style={{ fill: "var(--panel)" }} />
      {vertical ? (
        <>
          <rect x={x} y={y} width={w} height={40} style={{ fill: on ? "var(--panel-2)" : "var(--panel)" }} />
          <Icon x={x + w / 2 - 9} y={y + 11} width={18} height={18} style={{ color: iconColor, shapeRendering: "geometricPrecision" }} />
          {/* saat off, label naik agar ada ruang untuk baris "OFF" di bawahnya */}
          <text x={x + w / 2} y={y + (on ? 59 : 54)} textAnchor="middle" style={{ ...T, fill: fg, fontSize: 10.5, letterSpacing: "0.04em", fontWeight: 600 }}>
            {label.toUpperCase()}
          </text>
        </>
      ) : (
        <>
          <rect x={x} y={y} width={h} height={h} style={{ fill: on ? "var(--panel-2)" : "var(--panel)" }} />
          <Icon x={x + h / 2 - 9} y={y + h / 2 - 9} width={18} height={18} style={{ color: iconColor, shapeRendering: "geometricPrecision" }} />
          <text x={x + h + 14} y={y + 21} style={{ ...T, fill: fg, fontSize: 12, letterSpacing: "0.04em", fontWeight: 600 }}>
            {label.toUpperCase()}
          </text>
          <text x={x + h + 14} y={y + 37} style={{ ...T, fill: "var(--dim)", fontSize: 10.5 }}>
            {on ? sub : "off"}
          </text>
        </>
      )}
      {/* bingkai 1px di atas isi, sejajar piksel */}
      <rect
        x={x + 0.5}
        y={y + 0.5}
        width={w - 1}
        height={h - 1}
        style={{ fill: "none", stroke: hot ? "var(--primary)" : "var(--line)", strokeWidth: 1, transition: "stroke .2s" }}
      />
      {check && check !== "none" && on && (
        <g
          transform={vertical ? `translate(${x + w - 11} ${y + 11})` : `translate(${x + w - 13} ${y + 13})`}
          style={{ shapeRendering: "geometricPrecision" }}
        >
          <circle
            r={vertical ? 6.5 : 5.5}
            style={{
              fill: check === "ok" ? "var(--primary)" : "none",
              stroke: check === "ok" ? "var(--primary)" : "var(--line)",
              strokeWidth: 1.25,
              transition: "fill .2s, stroke .2s",
            }}
          />
          {check === "ok" && (
            <path d="M-2.8 0.2 L-0.7 2.3 L3 -1.9" fill="none" style={{ stroke: "var(--primary-foreground)", strokeWidth: 1.6, strokeLinecap: "square" }} />
          )}
        </g>
      )}
      {!on && vertical && (
        <text x={x + w / 2} y={y + 66.5} textAnchor="middle" style={{ ...T, fill: "var(--dim)", fontSize: 9, letterSpacing: "0.08em" }}>
          OFF
        </text>
      )}
    </g>
  )
}

/* ------------------------------------------------------------------ */
/* Engine: struk yang tercetak baris demi baris                        */
/* ------------------------------------------------------------------ */

const fmt = (n: number) => n.toLocaleString("en-US")

function Engine({
  box,
  phase,
  progress,
  run,
  srcOn,
  dstOn,
  clock,
}: {
  box: Box
  phase: Phase
  progress: number
  run: number
  srcOn: boolean[]
  dstOn: boolean[]
  clock: string
}) {
  const { x, y, w, h } = box
  const nSrc = srcOn.filter(Boolean).length
  const nDst = dstOn.filter(Boolean).length
  const files = SOURCES.reduce((a, s, i) => a + (srcOn[i] ? s.files : 0), 0)
  const idx = ORDER.indexOf(phase)
  const packHalf = progress > 0.6

  // status tiap langkah: "wait" | "run" | "ok"
  type St = "wait" | "run" | "ok"
  const at = (p: number): St => (idx > p ? "ok" : idx === p ? "run" : "wait")
  const steps: { k: string; v: string; st: St }[] = [
    { k: "Dump", v: `${nSrc} source${nSrc === 1 ? "" : "s"}`, st: at(0) },
    { k: "Compress", v: `${fmt(files)} file${files === 1 ? "" : "s"}`, st: idx > 1 || (idx === 1 && packHalf) ? "ok" : idx === 1 ? "run" : "wait" },
    { k: "Encrypt", v: "AES-256", st: idx > 1 ? "ok" : idx === 1 && packHalf ? "run" : "wait" },
    { k: "Ship", v: `${nDst} target${nDst === 1 ? "" : "s"}`, st: at(2) },
    { k: "Verify", v: idx >= 3 ? `${fmt(files)}/${fmt(files)} CRC` : "CRC check", st: at(3) },
  ]
  const running = phase !== "done"
  const pct = phase === "done" ? 1 : Math.min(1, (idx + (phase === "pack" ? progress : 0.5)) / 4)

  const px = x + 16
  const pw = w - 32
  const rowTop = y + 64
  const rh = 30
  const sans = "var(--font-geist-sans), ui-sans-serif, sans-serif"

  return (
    <g>
      <rect x={x} y={y} width={w} height={h} style={{ fill: "var(--panel)" }} />
      <rect x={x} y={y} width={w} height={32} style={{ fill: "var(--panel-2)" }} />
      <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} style={{ fill: "none", stroke: "var(--line)" }} />
      <text x={px} y={y + 20} style={{ ...T, fill: "var(--foreground)", fontSize: 11, letterSpacing: "0.08em", fontWeight: 600 }}>
        BASEUP ENGINE
      </text>
      <text x={x + w - 16} y={y + 20} textAnchor="end" style={{ ...T, fill: "var(--dim)", fontSize: 10.5 }}>
        {clock}
      </text>

      {/* job */}
      <text x={px} y={y + 53} style={{ fontFamily: sans, textRendering: "geometricPrecision", fill: "var(--foreground)", fontSize: 13, fontWeight: 600 }}>
        Job #{String(427 + run).padStart(4, "0")}
      </text>
      <text x={px + pw} y={y + 53} textAnchor="end" style={{ ...T, fill: "var(--dim)", fontSize: 10.5 }}>
        daily 02:00
      </text>

      {/* langkah */}
      {steps.map((s, i) => {
        const ry = rowTop + i * rh
        const ty = ry + 19
        return (
          <g key={s.k}>
            <line x1={px} x2={px + pw} y1={ry + 0.5} y2={ry + 0.5} style={{ stroke: "var(--line)", opacity: 0.6 }} />
            {s.st === "ok" ? (
              <rect x={px} y={ry + 11} width={8} height={8} style={{ fill: "var(--primary)" }} />
            ) : (
              <rect
                x={px + 0.5}
                y={ry + 11.5}
                width={7}
                height={7}
                style={{
                  fill: "none",
                  stroke: s.st === "run" ? "var(--primary)" : "var(--line)",
                  animation: s.st === "run" ? "blink .8s steps(1) infinite" : undefined,
                }}
              />
            )}
            <text
              x={px + 18}
              y={ty}
              style={{ fontFamily: sans, textRendering: "geometricPrecision", fill: s.st === "wait" ? "var(--dim)" : "var(--foreground)", fontSize: 12.5, fontWeight: 500, transition: "fill .2s" }}
            >
              {s.k}
            </text>
            <text
              x={px + pw}
              y={ty}
              textAnchor="end"
              style={{ ...T, fill: s.st === "wait" ? "var(--dim)" : "var(--muted-foreground)", fontSize: 11, transition: "fill .2s" }}
            >
              {s.v}
            </text>
          </g>
        )
      })}

      {/* progres */}
      <text x={px} y={y + h - 26} style={{ ...T, fill: running ? "var(--muted-foreground)" : "var(--primary)", fontSize: 10.5, letterSpacing: "0.06em", fontWeight: 600 }}>
        {PHASE_LABEL[phase].toUpperCase()}
      </text>
      <text x={px + pw} y={y + h - 26} textAnchor="end" style={{ ...T, fill: "var(--dim)", fontSize: 10.5 }}>
        {Math.round(pct * 100)}%
      </text>
      <rect x={px} y={y + h - 16} width={pw} height={4} style={{ fill: "var(--panel-2)" }} />
      <rect x={px} y={y + h - 16} width={Math.round(pw * pct)} height={4} style={{ fill: "var(--primary)", transition: "width .4s cubic-bezier(.16,1,.3,1)" }} />
    </g>
  )
}

/* ------------------------------------------------------------------ */
/* Pipeline                                                             */
/* ------------------------------------------------------------------ */

export type PipelineState = { phase: Phase; run: number }

export function Pipeline({
  vertical = false,
  className,
  restartKey = 0,
  onPhase,
}: {
  vertical?: boolean
  className?: string
  restartKey?: number
  onPhase?: (s: PipelineState) => void
}) {
  const g = React.useMemo(() => geometry(vertical), [vertical])
  const ref = React.useRef<SVGSVGElement>(null)
  const inView = useInView(ref, { amount: 0.25 })

  const [srcOn, setSrcOn] = React.useState([true, false, true, true])
  const [dstOn, setDstOn] = React.useState([true, true, false, true])
  const [hover, setHover] = React.useState<string | null>(null)
  const [phase, setPhase] = React.useState<Phase>("dump")
  const [run, setRun] = React.useState(0)
  const [progress, setProgress] = React.useState(0)
  const [clock, setClock] = React.useState("--:--")

  React.useEffect(() => {
    if (!inView) return
    const timers: number[] = []
    let cycle = 0
    const start = () => {
      const now = new Date()
      setClock(`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`)
      setRun((r) => (cycle++ === 0 ? r : r + 1))
      for (const p of PHASES) timers.push(window.setTimeout(() => setPhase(p.phase), p.at))
      timers.push(window.setTimeout(start, CYCLE))
    }
    start()
    return () => timers.forEach(clearTimeout)
  }, [inView, restartKey])

  React.useEffect(() => {
    if (inView) onPhase?.({ phase, run })
  }, [phase, run, onPhase, inView])

  // progres fase "pack" dinaikkan 8 langkah (bukan tiap frame) supaya SVG
  // tidak di-render ulang 60x per detik dan tidak berebut frame dengan scroll.
  // Bar progres sendiri bergerak halus lewat transisi CSS.
  React.useEffect(() => {
    if (phase !== "pack") return setProgress(phase === "dump" ? 0 : 1)
    setProgress(0)
    const STEPS = 8
    const timers = Array.from({ length: STEPS }, (_, i) =>
      window.setTimeout(() => setProgress((i + 1) / STEPS), ((i + 1) * 2000) / STEPS),
    )
    return () => timers.forEach(clearTimeout)
  }, [phase])

  const idx = ORDER.indexOf(phase)

  const toggle = (arr: boolean[], set: (v: boolean[]) => void, i: number) => {
    const next = arr.slice()
    next[i] = !next[i]
    if (next.some(Boolean)) set(next)
  }

  const base: React.CSSProperties = { fill: "none", stroke: "var(--line)", strokeWidth: 1 }
  const flow: React.CSSProperties = { fill: "none", stroke: "var(--primary)", strokeWidth: 1, strokeDasharray: "4 4", animation: "dash .6s linear infinite" }
  // Jejak hover: digambar dari node yang disentuh menuju engine (origin-aware), ease-out cepat.
  const hovered = hover ? { src: hover[0] === "s", i: Number(hover.slice(1)) } : null

  // garis 1px digeser setengah piksel supaya jatuh tepat di satu baris piksel
  const half = (d: string) => d.replace(/(-?\d+(?:\.\d+)?)/g, (n) => String(Number(n) + 0.5))

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${g.W} ${g.H}`}
      className={cn("h-auto w-full select-none", className)}
      style={{ shapeRendering: "crispEdges" }}
      role="img"
      aria-label="Baseup backup flow: databases and folders are packed, encrypted, shipped to several targets, then verified"
    >
      {SOURCES.map((s, i) => (
        <path key={s.key} d={half(g.srcPath(i))} style={base} opacity={srcOn[i] ? 1 : 0.4} />
      ))}
      {DESTS.map((d, j) => (
        <path key={d.key} d={half(g.dstPath(j))} style={base} opacity={dstOn[j] ? 1 : 0.4} />
      ))}
      {SOURCES.map((s, i) => srcOn[i] && phase === "dump" && <path key={`f-${s.key}`} d={half(g.srcPath(i))} style={flow} />)}
      {DESTS.map((d, j) => dstOn[j] && phase === "ship" && <path key={`f-${d.key}`} d={half(g.dstPath(j))} style={flow} />)}
      {hovered && (
        <path
          key={hover}
          d={half(hovered.src ? g.srcPath(hovered.i) : g.dstPath(hovered.i))}
          pathLength={1}
          style={
            {
              fill: "none",
              stroke: (hovered.src ? srcOn : dstOn)[hovered.i] ? "var(--primary)" : "var(--muted-foreground)",
              strokeWidth: 2,
              strokeDasharray: 1,
              "--trace-from": hovered.src ? 1 : -1,
              animation: "trace .32s cubic-bezier(0.23, 1, 0.32, 1) both",
            } as React.CSSProperties
          }
        />
      )}
      {g.joints.map(([cx, cy]) => (
        <rect key={`${cx}-${cy}`} x={cx - 3} y={cy - 3} width={7} height={7} style={{ fill: "var(--line)" }} />
      ))}

      {inView &&
        phase === "dump" &&
        SOURCES.map((s, i) =>
          srcOn[i] ? (
            <React.Fragment key={`${run}-s-${s.key}`}>
              <Packet d={g.srcPath(i)} dur={1100} delay={i * 90} />
              <Packet d={g.srcPath(i)} dur={1100} delay={i * 90 + 220} size={4} />
            </React.Fragment>
          ) : null,
        )}
      {inView &&
        phase === "ship" &&
        DESTS.map((d, j) =>
          dstOn[j] ? (
            <React.Fragment key={`${run}-d-${d.key}`}>
              <Packet d={g.dstPath(j)} dur={1000} delay={j * 110} />
              <Packet d={g.dstPath(j)} dur={1000} delay={j * 110 + 200} size={4} />
            </React.Fragment>
          ) : null,
        )}

      <Engine box={g.engine} phase={phase} progress={progress} run={run} srcOn={srcOn} dstOn={dstOn} clock={clock} />

      {SOURCES.map((s, i) => (
        <Node
          key={s.key}
          side="src"
          box={g.src[i]}
          label={s.label}
          sub={s.sub}
          Icon={s.Icon}
          vertical={vertical}
          on={srcOn[i]}
          hot={hover === `s${i}`}
          onHover={(v) => setHover(v ? `s${i}` : null)}
          onToggle={() => toggle(srcOn, setSrcOn, i)}
        />
      ))}
      {DESTS.map((d, j) => {
        let check: "none" | "wait" | "ok" = "none"
        if (idx >= 2) check = "wait"
        if (idx === 4 || (idx === 3 && j <= 1)) check = "ok"
        return (
          <Node
            key={d.key}
            side="dst"
            box={g.dst[j]}
            label={d.label}
            sub={d.sub}
            Icon={d.Icon}
            vertical={vertical}
            on={dstOn[j]}
            check={check}
            hot={hover === `d${j}`}
            onHover={(v) => setHover(v ? `d${j}` : null)}
            onToggle={() => toggle(dstOn, setDstOn, j)}
          />
        )
      })}
    </svg>
  )
}
