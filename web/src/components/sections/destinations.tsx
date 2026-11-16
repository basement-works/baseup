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
    for: "A second drive, a USB disk, a mapped network drive",
    browse: "Partitions with free space, then folders",
    modes: ["ZIP", "Mirror"],
  },
  {
    Icon: Network,
    name: "Network share (SMB)",
    for: "A Windows server or the NAS in your office",
    browse: "Server partitions (C$, D$) and shares, signed in as a server account",
    modes: ["ZIP", "Mirror"],
  },
  {
    Icon: Server,
    name: "SFTP / SSH",
    for: "Linux servers, Windows OpenSSH, any VPS",
    browse: "Folders on the server, password or private key",
    modes: ["ZIP"],
  },
  {
    Icon: Cloud,
    name: "S3 and compatibles",
    for: "AWS S3, Cloudflare R2, MinIO, Wasabi, Backblaze B2, DO Spaces",
    browse: "Buckets and folders, multipart upload for large files",
    modes: ["ZIP"],
  },
  {
    Icon: CloudUpload,
    name: "Google Drive & OneDrive",
    for: "Personal or work accounts, signed in through your browser",
    browse: "Uploads in 10 MB chunks, quota checked before sending",
    modes: ["ZIP"],
  },
]

export function Destinations() {
  const [hover, setHover] = React.useState<number | null>(null)
  return (
    <section id="targets" className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <SectionHead index="04" label="Targets" title="Keep a copy somewhere that won't fail with the server.">
        One job can ship to several targets at once. A good rule of thumb: one copy close by for quick restores, and one
        in another building or another city.
      </SectionHead>

      <div className="flex flex-col gap-(--gap)" onMouseLeave={() => setHover(null)}>
        <div className="label hidden grid-cols-[3.5rem_1.2fr_1.4fr_1.4fr_8rem] gap-(--gap) text-dim md:grid">
          <span />
          <span className="bg-panel-2 px-4 py-2.5">Type</span>
          <span className="bg-panel-2 px-4 py-2.5">Good for</span>
          <span className="bg-panel-2 px-4 py-2.5">What you can browse</span>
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
              "grid grid-cols-[3.5rem_1fr] gap-(--gap) transition-opacity duration-200 md:grid-cols-[3.5rem_1.2fr_1.4fr_1.4fr_8rem]",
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
            <Panel className="hidden items-center px-4 py-4 text-[15px] text-muted-foreground md:flex">{r.browse}</Panel>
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
        <Panel className="px-4 py-3.5 text-[13.5px] text-muted-foreground md:ml-[calc(3.5rem+var(--gap))]">
          For SFTP, S3, Google Drive, and OneDrive, the backup is written to a local staging folder first, then uploaded.
          Retention runs there too, so old versions are removed from the cloud as well.
        </Panel>
      </div>
    </section>
  )
}
