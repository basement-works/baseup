"use client"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Panel, SectionHead } from "@/components/kit/panel"

const QA = [
  {
    q: "What does it cost?",
    a: "Nothing. It's MIT-licensed: read it, fork it, run it at work. No one to ask.",
  },
  {
    q: "Does my data go through Basement Works?",
    a: "No. Baseup has no server. Files go straight from your machine to the targets you pick. Connection passwords stay on that machine, encrypted with AES-256-GCM. The only other call home is the update check, and you can switch it off.",
  },
  {
    q: "Can it run on a server nobody logs into?",
    a: "Yes. Turn on Windows Service mode in Settings. Baseup runs as SYSTEM, starts with the machine, and restarts itself if it dies. The desktop app becomes the remote control, and only one scheduler ever runs, so nothing doubles up.",
  },
  {
    q: "Why can't the service see my Z: drive?",
    a: "SYSTEM can't see drives mapped under your own account. Add a Network share target with the server's username and password instead. Baseup signs in by itself before writing.",
  },
  {
    q: "If Baseup disappears, can I still open my backups?",
    a: "Yes. Archives are plain ZIP, dumps are plain .sql. Encrypted ones open in 7-Zip or WinRAR with your password. Restore the dumps with mysql, psql, or sqlite3, same as always.",
  },
  {
    q: "How large a database can it handle?",
    a: "Everything streams, and ZIP64 covers files over 4 GB, so memory is never the limit. Free space and bandwidth are. S3 uploads go in parts, so a dropped connection doesn't send you back to zero.",
  },
  {
    q: "Which systems are supported?",
    a: "Windows 10 and 11, 64-bit. Your databases can live anywhere Baseup can reach, Linux servers included.",
  },
]

export function Faq() {
  return (
    <section id="faq" className="flex flex-col gap-(--gap) pt-28 md:pt-44">
      <SectionHead index="04" label="FAQ" title="What IT asks first." />
      <Accordion type="single" collapsible className="flex flex-col gap-(--gap)">
        {QA.map((x, i) => (
          <AccordionItem key={x.q} value={`q${i}`} className="border-0 not-last:border-b-0">
            <Panel>
              <AccordionTrigger className="items-center gap-4 px-5 py-5 text-left text-[17px] font-medium hover:no-underline md:px-8 md:text-lg [&[data-state=open]_.idx]:bg-primary [&[data-state=open]_.idx]:text-primary-foreground">
                <span className="flex items-center gap-4">
                  <span className="idx label bg-panel-2 px-1.5 py-0.5 text-muted-foreground transition-colors">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {x.q}
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-5 pb-6 text-[15.5px] leading-[1.65] text-muted-foreground md:pr-24 md:pl-[4.75rem] md:text-base">
                {x.a}
              </AccordionContent>
            </Panel>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  )
}
