import { Plus } from "lucide-react"
import { Container, SectionHeader } from "@/components/site/ui"
import type { Dict } from "@/lib/i18n"

/** FAQ tanpa JavaScript: <details name> membuat hanya satu jawaban terbuka sekaligus. */
export function Faq({ t }: { t: Dict["faq"] }) {
  return (
    <section id="faq" className="border-t py-20 md:py-28">
      <Container className="grid gap-12 lg:grid-cols-[1fr_1.6fr] lg:gap-20">
        {/* kolom judul menempel saat daftar pertanyaan digulir */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionHeader eyebrow={t.eyebrow} title={t.title}>
            {t.more}
          </SectionHeader>
        </div>
        <div className="border-t">
          {t.items.map((x) => (
            <details key={x.q} name="faq" className="faq-item group border-b">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-[16px] font-medium outline-none select-none focus-visible:underline focus-visible:underline-offset-4 [&::-webkit-details-marker]:hidden">
                {x.q}
                <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-open:rotate-45" />
              </summary>
              <p className="pr-10 pb-5 text-pretty text-[15px] leading-[1.65] text-muted-foreground">{x.a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  )
}
