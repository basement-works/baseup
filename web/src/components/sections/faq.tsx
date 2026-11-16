"use client"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Panel, SectionHead } from "@/components/kit/panel"

const QA = [
  {
    q: "What does it cost?",
    a: "Nothing. The source is MIT-licensed, so you can read it, change it, and run it at work without asking anyone.",
  },
  {
    q: "Does my data go through basement works?",
    a: "No. Baseup has no server of its own. Files go straight from your machine to the targets you pick. Connection passwords are stored on that machine, encrypted with AES-256-GCM, and never sent to the app's UI. The only other outbound request is the update check, and you can turn it off.",
  },
  {
    q: "Can it run on a server nobody logs into?",
    a: "Yes. Switch to Windows Service mode in Settings. Baseup then runs as the SYSTEM account through Task Scheduler, starts with the machine, and restarts itself if it stops. The desktop app becomes a control panel, and only one scheduler is ever active, so runs never double up.",
  },
  {
    q: "Why can't the service see my Z: drive?",
    a: "The SYSTEM account can't see drives mapped under your own Windows account. Add a Network share target with the server's username and password instead. Baseup signs in to that server itself before writing.",
  },
  {
    q: "If Baseup disappears, can I still open my backups?",
    a: "Yes. Archives are plain ZIP and dumps are plain .sql. Encrypted archives use the WinZip AES format, so 7-Zip or WinRAR opens them with your password. Import the dumps with mysql, psql, or sqlite3 as usual.",
  },
  {
    q: "How large a database can it handle?",
    a: "Dumps and archives are written as streams, and ZIP64 covers files over 4 GB, so size isn't limited by memory. The real limits are free space at the target and your network. S3 uploads are multipart, so a dropped connection doesn't start over from zero.",
  },
  {
    q: "Which systems are supported?",
    a: "Windows 10 and 11, 64-bit. The databases you back up can live on other machines, Linux servers included, as long as the machine running Baseup can reach them.",
  },
]

export function Faq() {
  return (
    <section id="faq" className="flex flex-col gap-(--gap) pt-16 md:pt-28">
      <SectionHead index="05" label="FAQ" title="What IT teams usually ask first." />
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
