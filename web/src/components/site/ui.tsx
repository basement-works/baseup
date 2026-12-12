import * as React from "react"
import { ArrowDownToLine } from "lucide-react"
import { cn } from "@/lib/utils"
import { site } from "@/lib/site"

const base =
  "inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-[14px] font-medium whitespace-nowrap select-none transition-[background-color,color,border-color,transform] duration-150 ease-out active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0"

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  "aria-label": ariaLabel,
}: {
  href: string
  "aria-label"?: string
  variant?: "primary" | "outline" | "outline-dark"
  size?: "md" | "lg"
  className?: string
  children: React.ReactNode
}) {
  return (
    <a
      href={href}
      aria-label={ariaLabel}
      className={cn(
        base,
        size === "lg" && "h-11 px-5 text-[15px]",
        variant === "primary" && "bg-primary text-primary-foreground hover:bg-primary/85",
        variant === "outline" && "border border-input bg-background text-foreground hover:bg-accent",
        variant === "outline-dark" && "border border-white/15 text-white hover:bg-white/8",
        className,
      )}
    >
      {children}
    </a>
  )
}

export function DownloadButton({ size = "lg", label }: { size?: "md" | "lg"; label: string }) {
  return (
    <ButtonLink href={site.download} size={size}>
      <ArrowDownToLine />
      {label}
    </ButtonLink>
  )
}

/** Isi section di dalam bingkai halaman. */
export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("px-6 md:px-14", className)}>{children}</div>
}

/** Label kecil mono, huruf besar. */
export function Eyebrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <p className={cn("font-mono text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase", className)}>
      {children}
    </p>
  )
}

export function SectionHeader({
  eyebrow,
  title,
  children,
  className,
}: {
  eyebrow: string
  title: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      <Eyebrow className="mb-5">{eyebrow}</Eyebrow>
      <h2 className="text-balance text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.04em]">{title}</h2>
      {children ? <p className="mt-5 max-w-xl text-pretty text-[17px] leading-[1.6] text-muted-foreground">{children}</p> : null}
    </div>
  )
}
