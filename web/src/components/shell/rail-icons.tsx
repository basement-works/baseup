"use client"

import * as React from "react"
import { motion, useReducedMotion } from "motion/react"

/*
  Ikon rail Baseup.
  Grid 20×20, dirender tepat 20px. Semua garis 1px berpusat di koordinat .5
  sehingga jatuh pas di satu baris piksel: tajam di layar 1x maupun 2x.
  Garis lurus memakai crispEdges; diagonal/lengkung memakai geometricPrecision.
  Setiap garis "tergambar" saat tampil pertama kali dan saat di-hover.
*/

type Part =
  | { el: "rect"; x: number; y: number; w: number; h: number; accent?: boolean; fill?: boolean }
  | { el: "path"; d: string; accent?: boolean; smooth?: boolean }

export type RailIconName = "top" | "how-it-works" | "features" | "try" | "targets" | "faq" | "theme-dark" | "theme-light"

const ICONS: Record<RailIconName, Part[]> = {
  // tumpukan database: tiga irisan, irisan atas menyala
  top: [
    { el: "rect", x: 3.5, y: 3.5, w: 13, h: 3, accent: true },
    { el: "rect", x: 3.5, y: 8.5, w: 13, h: 3 },
    { el: "rect", x: 3.5, y: 13.5, w: 13, h: 3 },
  ],
  // alur: kotak sumber → siku → kotak tujuan
  "how-it-works": [
    { el: "rect", x: 2.5, y: 2.5, w: 6, h: 6 },
    { el: "path", d: "M5.5 8.5 V14.5 H11.5" },
    { el: "rect", x: 11.5, y: 11.5, w: 6, h: 6, accent: true },
  ],
  // grid fitur 2×2, satu sel menyala
  features: [
    { el: "rect", x: 2.5, y: 2.5, w: 6, h: 6 },
    { el: "rect", x: 11.5, y: 2.5, w: 6, h: 6, accent: true },
    { el: "rect", x: 2.5, y: 11.5, w: 6, h: 6 },
    { el: "rect", x: 11.5, y: 11.5, w: 6, h: 6 },
  ],
  // terminal: bingkai, prompt, kursor
  try: [
    { el: "rect", x: 2.5, y: 3.5, w: 15, h: 13 },
    { el: "path", d: "M6.5 8.5 L8.5 10.5 L6.5 12.5", smooth: true },
    { el: "path", d: "M10.5 12.5 H13.5", accent: true },
  ],
  // drive: bodi, garis tengah, dua lampu
  targets: [
    { el: "rect", x: 2.5, y: 5.5, w: 15, h: 9 },
    { el: "path", d: "M2.5 10.5 H17.5" },
    { el: "rect", x: 12, y: 12, w: 1, h: 1, fill: true, accent: true },
    { el: "rect", x: 14, y: 12, w: 1, h: 1, fill: true },
  ],
  // tanda tanya dalam bingkai
  faq: [
    { el: "rect", x: 2.5, y: 2.5, w: 15, h: 15 },
    { el: "path", d: "M7.5 8 C7.5 5.6 12.5 5.6 12.5 8 C12.5 9.8 10.5 9.6 10.5 11.5", smooth: true },
    { el: "rect", x: 10, y: 13, w: 1, h: 1, fill: true, accent: true },
  ],
  // tema: kotak kontras, separuh terisi
  "theme-dark": [
    { el: "rect", x: 4.5, y: 4.5, w: 11, h: 11 },
    { el: "rect", x: 10, y: 5, w: 5, h: 10, fill: true, accent: true },
  ],
  "theme-light": [
    { el: "rect", x: 4.5, y: 4.5, w: 11, h: 11 },
    { el: "rect", x: 5, y: 5, w: 5, h: 10, fill: true, accent: true },
  ],
}

const EASE = [0.65, 0, 0.35, 1] as const

export function RailIcon({
  name,
  active = false,
  hot = false,
  play = 0,
  delay = 0,
}: {
  name: RailIconName
  /** seksi aktif: bagian aksen berwarna oranye */
  active?: boolean
  /** sedang di-hover */
  hot?: boolean
  /** naikkan angka ini untuk menggambar ulang */
  play?: number
  /** jeda sebelum gambar pertama */
  delay?: number
}) {
  const reduced = useReducedMotion()
  const parts = ICONS[name]
  const first = play === 0
  const base = first ? delay : 0

  return (
    <svg width={20} height={20} viewBox="0 0 20 20" fill="none" aria-hidden className="block shrink-0 overflow-visible">
      <g key={play}>
        {parts.map((p, i) => {
          const color = p.accent && (active || hot) ? "var(--primary)" : "currentColor"
          const t = { duration: first ? 0.7 : 0.5, delay: base + i * (first ? 0.12 : 0.07), ease: EASE }
          if (p.el === "rect" && p.fill) {
            return (
              <motion.rect
                key={i}
                x={p.x}
                y={p.y}
                width={p.w}
                height={p.h}
                shapeRendering="crispEdges"
                style={{ fill: color, transition: "fill .2s" }}
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ ...t, delay: t.delay + 0.25 }}
              />
            )
          }
          const common = {
            stroke: color,
            strokeWidth: 1,
            strokeLinecap: "square" as const,
            strokeLinejoin: "miter" as const,
            initial: reduced ? false : { pathLength: 0 },
            animate: { pathLength: 1 },
            transition: t,
            style: { transition: "stroke .2s" },
          }
          return p.el === "rect" ? (
            <motion.rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} shapeRendering="crispEdges" {...common} />
          ) : (
            <motion.path key={i} d={p.d} shapeRendering={p.smooth ? "geometricPrecision" : "crispEdges"} {...common} />
          )
        })}
      </g>
    </svg>
  )
}
