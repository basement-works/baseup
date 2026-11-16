import * as React from "react"
import { cn } from "@/lib/utils"

/** Panel datar bersudut tegas, ditumpuk dengan celah 4px. */
export function Panel({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("hairline relative bg-panel", className)} {...props} />
}

/** Baris kepala panel: sel ikon + label mono + penghitung. */
export function PanelHead({
  icon,
  label,
  count,
  className,
  children,
}: {
  icon?: React.ReactNode
  label: React.ReactNode
  count?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div className={cn("flex h-10 items-stretch gap-(--gap)", className)}>
      {icon && (
        <div className="grid w-10 shrink-0 place-items-center bg-panel-2 text-foreground [&_svg]:size-4">{icon}</div>
      )}
      <div className="flex min-w-0 flex-1 items-center justify-between gap-3 bg-panel-2 px-3">
        <span className="label truncate text-foreground">{label}</span>
        {children}
        {count != null && <Count>{count}</Count>}
      </div>
    </div>
  )
}

export function Count({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground", className)}>
      {children}
    </span>
  )
}

/** Empat siku di sudut, seperti bingkai bidik. */
export function Brackets({ className, size = 10 }: { className?: string; size?: number }) {
  const s = { width: size, height: size }
  const base = "pointer-events-none absolute border-primary"
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0 z-10", className)}>
      <span className={cn(base, "top-0 left-0 border-t-2 border-l-2")} style={s} />
      <span className={cn(base, "top-0 right-0 border-t-2 border-r-2")} style={s} />
      <span className={cn(base, "bottom-0 left-0 border-b-2 border-l-2")} style={s} />
      <span className={cn(base, "right-0 bottom-0 border-r-2 border-b-2")} style={s} />
    </span>
  )
}

/** Kepala seksi: nomor + label kecil, judul besar, keterangan. */
export function SectionHead({
  index,
  label,
  title,
  children,
  className,
}: {
  index: string
  label: string
  title: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("grid gap-(--gap)", children && "md:grid-cols-2", className)}>
      <Panel className="flex flex-col justify-between gap-12 p-5 md:p-8">
        <div className="label flex items-center gap-3 text-muted-foreground">
          <span className="bg-primary px-1.5 py-0.5 text-primary-foreground">{index}</span>
          {label}
        </div>
        <h2 className="text-balance text-[clamp(2rem,4.4vw,3.6rem)] leading-[0.98] font-semibold tracking-[-0.035em]">
          {title}
        </h2>
      </Panel>
      {children && (
        <Panel className="flex items-end p-5 text-pretty text-[15px] leading-relaxed text-muted-foreground md:p-8 md:text-base">
          <div className="max-w-md">{children}</div>
        </Panel>
      )}
    </div>
  )
}
