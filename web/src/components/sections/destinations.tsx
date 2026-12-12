import { Cloud, CloudUpload, HardDrive, Network, Server } from "lucide-react"
import { Container, SectionHeader } from "@/components/site/ui"
import type { Dict } from "@/lib/i18n"

const META = [
  { Icon: HardDrive, mirror: true },
  { Icon: Network, mirror: true },
  { Icon: Server, mirror: false },
  { Icon: Cloud, mirror: false },
  { Icon: CloudUpload, mirror: false },
]

export function Destinations({ t }: { t: Dict["targets"] }) {
  const items = t.items.map((x, i) => ({ ...x, ...META[i] }))
  return (
    <section id="targets" className="border-t pt-20 md:pt-28">
      <Container>
        <SectionHeader eyebrow={t.eyebrow} title={t.title}>
          {t.sub}
        </SectionHeader>

      </Container>

      <div className="mt-16 grid border-t sm:grid-cols-2 lg:grid-cols-5">
        {items.map((t) => (
          <div key={t.name} className="flex flex-col border-b p-7 sm:border-r lg:border-b-0 lg:last:border-r-0">
            <t.Icon className="mb-8 size-5 text-muted-foreground" />
            <h3 className="text-[15.5px] font-semibold">{t.name}</h3>
            <p className="mt-1.5 text-pretty text-[14px] leading-[1.5] text-muted-foreground">{t.for}</p>
            <p className="mt-auto pt-6 font-mono text-[11.5px] tracking-[0.06em] text-muted-foreground uppercase">
              {t.mirror ? "zip · mirror" : "zip"}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}
