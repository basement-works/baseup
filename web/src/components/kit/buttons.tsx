"use client"

import * as React from "react"
import { ArrowDownToLine, ArrowRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { site } from "@/lib/site"
import { useScramble } from "./scramble"

const base =
  "group flex h-12 items-stretch gap-[3px] font-mono text-[13px] font-medium tracking-[0.06em] select-none transition-transform duration-150 ease-snap active:scale-[0.97]"

/** Tombol utama: blok oranye + sel ikon terpisah. Tombolnya diam; hanya label mono yang teracak saat hover. */
export function DownloadButton({ className, label = "Download for Windows" }: { className?: string; label?: string }) {
  const [text, run] = useScramble(label.toUpperCase())
  return (
    <a href={site.download} onMouseEnter={run} onFocus={run} className={cn(base, "text-primary-foreground", className)}>
      <span className="flex items-center bg-primary px-4 transition-colors duration-150 ease-out group-hover:bg-[#ff5c22]">
        {text}
      </span>
      <span className="grid w-12 place-items-center overflow-hidden bg-primary transition-colors duration-150 ease-out group-hover:bg-[#ff5c22]">
        <ArrowDownToLine className="size-4 transition-transform duration-200 ease-snap group-hover:translate-y-0.5" />
      </span>
    </a>
  )
}

export function GhostButton({
  children,
  onClick,
  href,
  className,
  icon,
}: {
  children: string
  onClick?: () => void
  href?: string
  className?: string
  icon?: React.ReactNode
}) {
  const [text, run] = useScramble(children.toUpperCase())
  const cls = cn(base, "text-foreground", className)
  const inner = (
    <>
      <span className="flex items-center bg-panel-2 px-4 transition-colors duration-150 ease-out group-hover:bg-accent">{text}</span>
      <span className="grid w-12 place-items-center bg-panel-2 transition-colors duration-150 ease-out group-hover:bg-accent [&_svg]:size-4">
        {icon ?? <ArrowRight className="transition-transform duration-200 ease-snap group-hover:translate-x-0.5" />}
      </span>
    </>
  )
  return href ? (
    <a href={href} onMouseEnter={run} onFocus={run} className={cls}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} onMouseEnter={run} onFocus={run} className={cls}>
      {inner}
    </button>
  )
}
