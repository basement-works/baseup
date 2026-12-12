import {
  BellRing,
  CalendarClock,
  Check,
  Copy,
  Filter,
  Layers,
  LockKeyhole,
  Repeat,
  RotateCcw,
  ServerCog,
  ShieldCheck,
} from "lucide-react"
import { Container, SectionHeader } from "@/components/site/ui"
import type { Dict } from "@/lib/i18n"

const CHECKS = [
  ["sales_db.sql", "read"],
  ["htdocs/app/index.php", "crc"],
  ["uploads/2026/11/inv-0412.pdf", "crc"],
  ["inventory.db", "read"],
] as const

function VerifyCard({ t }: { t: Dict["features"] }) {
  return (
    <div className="rounded-lg border bg-subtle">
      {CHECKS.map(([file, how]) => (
        <div key={file} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
          <Check className="size-4 shrink-0 text-success" />
          <span className="truncate font-mono text-[12.5px]">{file}</span>
          <span className="ml-auto hidden shrink-0 text-[12.5px] text-muted-foreground sm:inline">{how === "read" ? t.readToEnd : t.crcMatch}</span>
        </div>
      ))}
    </div>
  )
}

function EncryptCard({ note }: { note: string }) {
  return (
    <div className="rounded-lg border bg-subtle p-4">
      <div className="mb-3 flex items-center justify-between gap-3 text-[12.5px]">
        <span className="min-w-0 truncate font-mono">backup-2026-11-15.sql.zip</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
          <LockKeyhole className="size-3.5" />
          AES-256
        </span>
      </div>
      <p className="font-mono text-[12.5px] leading-relaxed break-all text-muted-foreground/70">
        9f3a 0c7e d21b 66a0 4e8f b913 c05d 7a2e 18f4 e3c9 5b70 aa21 0d6f 92be 47c1 f80a 3e5d c264 b7a9 1f03
      </p>
      <p className="mt-3 border-t pt-3 text-[12.5px] text-muted-foreground">{note}</p>
    </div>
  )
}

const ICONS = [RotateCcw, CalendarClock, Layers, Copy, Filter, Repeat, BellRing, ServerCog]

export function Features({ t }: { t: Dict["features"] }) {
  return (
    <section id="features" className="border-t pt-20 md:pt-28">
      <Container>
        <SectionHeader eyebrow={t.eyebrow} title={t.title} />

        <div className="mt-14 grid gap-4 lg:grid-cols-2">
          <article className="flex min-w-0 flex-col gap-6 rounded-lg border bg-card p-5 sm:p-6 md:p-8">
            <div>
              <ShieldCheck className="mb-4 size-5" />
              <h3 className="mb-2 text-[21px] font-semibold tracking-[-0.025em]">{t.verifyTitle}</h3>
              <p className="max-w-md text-pretty text-[15px] leading-[1.6] text-muted-foreground">
                {t.verifyBody}
              </p>
            </div>
            <VerifyCard t={t} />
          </article>
          <article className="flex min-w-0 flex-col gap-6 rounded-lg border bg-card p-5 sm:p-6 md:p-8">
            <div>
              <LockKeyhole className="mb-4 size-5" />
              <h3 className="mb-2 text-[21px] font-semibold tracking-[-0.025em]">{t.encryptTitle}</h3>
              <p className="max-w-md text-pretty text-[15px] leading-[1.6] text-muted-foreground">
                {t.encryptBody}
              </p>
            </div>
            <EncryptCard note={t.encryptNote} />
          </article>
        </div>

      </Container>

      <div className="mt-20 grid border-t sm:grid-cols-2 lg:grid-cols-4">
        {t.items.map(({ t: title, d }, i) => {
          const Icon = ICONS[i]
          return (
          <div key={title} className="border-b p-7 sm:border-r sm:nth-[2n]:border-r-0 lg:nth-[2n]:border-r lg:nth-[4n]:border-r-0 lg:nth-last-[-n+4]:border-b-0 md:p-9">
            <Icon className="mb-5 size-5 text-muted-foreground" />
            <h3 className="mb-1.5 text-[15.5px] font-semibold">{title}</h3>
            <p className="text-pretty text-[14.5px] leading-[1.55] text-muted-foreground">{d}</p>
          </div>
          )
        })}
      </div>
    </section>
  )
}
