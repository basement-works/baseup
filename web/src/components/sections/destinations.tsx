"use client"

import * as React from "react"
import { motion } from "motion/react"
import { Cloud, CloudUpload, HardDrive, Network, Server } from "lucide-react"
import { Panel, SectionHead } from "@/components/kit/panel"
import { Scramble } from "@/components/kit/scramble"
import { cn } from "@/lib/utils"

const ROWS = [
  {
    Icon: HardDrive,
    name: "This computer",
    for: "Second drive, USB disk",
    modes: ["ZIP", "Mirror"],
  },
  {
    Icon: Network,
    name: "Network share (SMB)",
    for: "Windows server or office NAS",
    modes: ["ZIP", "Mirror"],
  },
  {
    Icon: Server,
    name: "SFTP / SSH",
    for: "Linux, OpenSSH, any VPS",
    modes: ["ZIP"],
  },
  {
    Icon: Cloud,
    name: "S3 and compatibles",
    for: "AWS, R2, MinIO, Wasabi, B2",
    modes: ["ZIP"],
  },
  {
    Icon: CloudUpload,
    name: "Google Drive & OneDrive",
    for: "Personal or work accounts",
    modes: ["ZIP"],
  },
]

export function Destinations() {
  const [hover, setHover] = React.useState<number | null>(null)
  return (
    <section id="targets" className="flex flex-col gap-(--gap) pt-28 md:pt-44">
      <SectionHead index="03" label="Targets" title="Keep a copy the server can't take down with it.">
        One close by for fast restores. One far away for bad days.
      </SectionHead>

      <div className="flex flex-col gap-(--gap)" onMouseLeave={() => setHover(null)}>
        <div className="label hidden grid-cols-[3.5rem_1.2fr_1.6fr_8rem] gap-(--gap) text-dim md:grid">
          <span />
          <span className="bg-panel-2 px-4 py-2.5">Type</span>
          <span className="bg-panel-2 px-4 py-2.5">Good for</span>
          <span className="bg-panel-2 px-4 py-2.5">Mode</span>
        </div>
        {ROWS.map((r, i) => (
          <motion.div
            key={r.name}
            initial={{ opacity: 0, x: -16 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "0px 0px -8% 0px" }}
            transition={{ duration: 0.6, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
            onMouseEnter={() => setHover(i)}
            className={cn(
              "grid grid-cols-[3.5rem_1fr] gap-(--gap) transition-opacity duration-200 md:grid-cols-[3.5rem_1.2fr_1.6fr_8rem]",
              hover !== null && hover !== i && "opacity-40",
            )}
          >
            <Panel
              className={cn(
                "row-span-3 grid place-items-center transition-colors duration-200 md:row-span-1",
                hover === i && "bg-primary text-primary-foreground",
              )}
            >
              <r.Icon className="size-5" />
            </Panel>
            <Panel className="flex items-center px-4 py-4">
              <Scramble text={r.name} className="text-[17px] font-semibold tracking-[-0.01em]" />
            </Panel>
            <Panel className="flex items-center px-4 py-3 text-[15px] text-muted-foreground md:py-4">{r.for}</Panel>
            <Panel className="flex items-center gap-1.5 px-4 py-3 md:py-4">
              {r.modes.map((m) => (
                <span
                  key={m}
                  className={cn("label px-1.5 py-0.5", m === "Mirror" ? "bg-primary/15 text-primary" : "bg-background text-muted-foreground")}
                >
                  {m}
                </span>
              ))}
            </Panel>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
