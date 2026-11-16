"use client"

import * as React from "react"

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>=_"

function scrambleFrame(text: string, p: number) {
  const settled = Math.floor(p * text.length)
  let s = ""
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    s += i < settled || c === " " ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0]
  }
  return s
}

/** Hook: kembalikan teks yang sedang diacak dan fungsi pemicunya. */
export function useScramble(text: string, duration = 480) {
  const [out, setOut] = React.useState(text)
  const raf = React.useRef(0)
  React.useEffect(() => setOut(text), [text])
  const run = React.useCallback(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    cancelAnimationFrame(raf.current)
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration)
      setOut(scrambleFrame(text, p))
      if (p < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }, [text, duration])
  React.useEffect(() => () => cancelAnimationFrame(raf.current), [])
  return [out, run] as const
}

/** Teks yang diacak lalu tersusun kembali saat hover/fokus, atau saat pertama tampil. */
export function Scramble({
  text,
  className,
  trigger = "hover",
  duration = 520,
}: {
  text: string
  className?: string
  trigger?: "hover" | "mount"
  duration?: number
}) {
  const [out, run] = useScramble(text, duration)
  React.useEffect(() => {
    if (trigger === "mount") run()
  }, [trigger, run])
  return (
    <span
      className={className}
      aria-label={text}
      onMouseEnter={trigger === "hover" ? run : undefined}
    >
      <span aria-hidden>{out}</span>
    </span>
  )
}
