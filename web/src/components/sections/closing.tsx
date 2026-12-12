import { GithubIcon } from "@/components/brand/mark"
import { ButtonLink, Container, DownloadButton } from "@/components/site/ui"
import type { Dict } from "@/lib/i18n"
import { site } from "@/lib/site"

export function Closing({ t, ui }: { t: Dict["closing"]; ui: Dict["ui"] }) {
  return (
      <section className="border-t py-20 md:py-28">
        <Container>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.05] font-semibold tracking-[-0.04em]">
              {t.title}
            </h2>
            <p className="mx-auto mt-4 max-w-md text-pretty text-[17px] text-muted-foreground">
              {t.sub}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <DownloadButton label={ui.downloadWindows} />
              <ButtonLink href={site.repo} variant="outline" size="lg">
                <GithubIcon />
                {ui.sourceCode}
              </ButtonLink>
            </div>
          </div>
        </Container>
      </section>
  )
}
