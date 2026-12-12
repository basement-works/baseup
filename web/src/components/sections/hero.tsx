import { LogoMarquee } from "@/components/site/logo-marquee"
import { StackArt } from "@/components/site/stack-art"
import { ButtonLink, Container, DownloadButton } from "@/components/site/ui"
import { fill, type Dict } from "@/lib/i18n"
import { site } from "@/lib/site"

export function Hero({ t, ui }: { t: Dict["hero"]; ui: Dict["ui"] }) {
  return (
    <section id="top">
      <Container className="pt-20 pb-6 text-center md:pt-28">
        <a
          href={`${site.repo}/releases/latest`}
          className="group inline-flex items-center gap-2.5 rounded-full border bg-background py-1 pr-3 pl-1.5 text-[13px] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-accent"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.06em] text-success uppercase">
            <span className="relative flex size-1.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-success opacity-60" />
              <span className="relative size-1.5 rounded-full bg-success" />
            </span>
            {t.badgeNew}
          </span>
          <span className="text-foreground/80">{fill(t.badgeOut, { v: site.version })}</span>
          <span aria-hidden className="text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5">→</span>
        </a>
        <h1 className="mx-auto mt-8 max-w-4xl text-[clamp(2.75rem,7vw,5.25rem)] leading-[1] font-semibold tracking-[-0.04em]">
          {t.line1}
          <br />
          {t.line2}{" "}
          <span className="-mb-[0.12em] inline-block bg-linear-to-r pb-[0.12em] from-[#ff5a1f] to-[#c2410c] bg-clip-text text-transparent dark:from-[#ff8a50] dark:to-[#ff4500]">
            Baseup.
          </span>
        </h1>
        <p className="mx-auto mt-7 max-w-xl text-balance text-[18px] leading-[1.6] text-foreground/75">
          {t.sub}
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <DownloadButton label={ui.downloadWindows} />
          <ButtonLink href="#how-it-works" variant="outline" size="lg">
            {t.how}
          </ButtonLink>
        </div>
        <p className="mt-5 font-mono text-[12px] text-muted-foreground">
          {fill(t.meta, { v: site.version })}
        </p>

        <StackArt label={t.art} className="mx-auto mt-14 w-full max-w-[880px] md:mt-20" />
      </Container>

      <div className="border-t">
        <p className="px-6 pt-12 text-center text-[15px] text-foreground/80">{t.worksWith}</p>
        <LogoMarquee />
      </div>
    </section>
  )
}
